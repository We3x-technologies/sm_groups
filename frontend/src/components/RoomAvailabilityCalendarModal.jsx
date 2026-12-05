import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { roomAvailabilityBlockApi } from '../services/api';

const SOURCES = [
    { value: 'agoda', label: 'Agoda' },
    { value: 'booking_com', label: 'Booking.com' },
    { value: 'other', label: 'Other' },
    { value: 'maintenance', label: 'Maintenance' },
    { value: 'manual', label: 'Manual' },
];

const toYmd = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const formatDate = (date) => {
    if (!date) return '';
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
};

const RoomAvailabilityCalendarModal = ({ room, onClose }) => {
    const today = toYmd(new Date());
    const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const [blocks, setBlocks] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [editingBlock, setEditingBlock] = useState(null);
    const [form, setForm] = useState({
        start_date: '',
        end_date: '',
        source: 'manual',
        external_reference: '',
        notes: '',
    });

    const loadBlocks = useCallback(async () => {
        setIsLoading(true);
        setError('');
        try {
            const response = await roomAvailabilityBlockApi.list(room.id || room.room_id);
            if (!response?.success) {
                setError(response?.error || 'Could not load room availability blocks.');
                setBlocks([]);
            } else {
                setBlocks(response.data?.data?.blocks || []);
            }
        } catch (requestError) {
            setBlocks([]);
            setError(requestError.message || 'Could not load room availability blocks.');
        } finally {
            setIsLoading(false);
        }
    }, [room.id, room.room_id]);

    useEffect(() => {
        loadBlocks();
    }, [loadBlocks]);

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === 'Escape' && !isSaving) onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isSaving, onClose]);

    const calendarDays = useMemo(() => {
        const firstWeekday = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
        const monthLength = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
        return [
            ...Array(firstWeekday).fill(null),
            ...Array.from({ length: monthLength }, (_, index) =>
                toYmd(new Date(month.getFullYear(), month.getMonth(), index + 1))
            ),
        ];
    }, [month]);

    const activeBlocks = useMemo(
        () => blocks.filter((block) => block.status === 'active' && block.end_date > today),
        [blocks, today]
    );

    const resetForm = () => {
        setEditingBlock(null);
        setForm({
            start_date: '',
            end_date: '',
            source: 'manual',
            external_reference: '',
            notes: '',
        });
    };

    const editBlock = (block) => {
        setEditingBlock(block);
        setForm({
            start_date: block.start_date,
            end_date: block.end_date,
            source: block.source,
            external_reference: block.external_reference || '',
            notes: block.notes || '',
        });
        setError('');
        setNotice('');
    };

    const selectCalendarDate = (date) => {
        const matchingBlock = activeBlocks.find(
            (block) => block.start_date <= date && date < block.end_date
        );
        if (matchingBlock) {
            editBlock(matchingBlock);
            return;
        }
        setError('');
        setNotice('');
        if (editingBlock) {
            setEditingBlock(null);
            setForm({
                start_date: date,
                end_date: '',
                source: 'manual',
                external_reference: '',
                notes: '',
            });
            return;
        }
        if (!form.start_date || form.end_date || date <= form.start_date) {
            setForm((current) => ({ ...current, start_date: date, end_date: '' }));
        } else {
            setForm((current) => ({ ...current, end_date: date }));
        }
    };

    const saveBlock = async (event) => {
        event.preventDefault();
        setError('');
        setNotice('');
        if (!form.start_date || !form.end_date || form.end_date <= form.start_date) {
            setError('Choose a check-in date and a checkout date after it.');
            return;
        }
        if (form.start_date < today) {
            setError('Check-in cannot be in the past.');
            return;
        }

        setIsSaving(true);
        const payload = {
            room_id: Number(room.id || room.room_id),
            ...form,
            external_reference: form.external_reference.trim() || null,
            notes: form.notes.trim() || null,
        };
        let response;
        try {
            response = editingBlock
                ? await roomAvailabilityBlockApi.update({ ...payload, id: editingBlock.id })
                : await roomAvailabilityBlockApi.create(payload);
        } catch (requestError) {
            setError(requestError.message || 'Could not save this availability block.');
            setIsSaving(false);
            return;
        }
        setIsSaving(false);
        if (!response?.success) {
            setError(response?.error || 'Could not save this availability block.');
            return;
        }
        setNotice(editingBlock ? 'Availability block updated.' : 'Availability block created.');
        resetForm();
        await loadBlocks();
    };

    const cancelBlock = async (block) => {
        if (!window.confirm(`Cancel the ${formatDate(block.start_date)} – ${formatDate(block.end_date)} block?`)) {
            return;
        }
        setIsSaving(true);
        setError('');
        setNotice('');
        let response;
        try {
            response = await roomAvailabilityBlockApi.cancel(block.id);
        } catch (requestError) {
            setError(requestError.message || 'Could not cancel this availability block.');
            setIsSaving(false);
            return;
        }
        setIsSaving(false);
        if (!response?.success) {
            setError(response?.error || 'Could not cancel this availability block.');
            return;
        }
        if (editingBlock?.id === block.id) resetForm();
        setNotice('Availability block cancelled.');
        await loadBlocks();
    };

    const blockForDate = (date) =>
        activeBlocks.find((block) => block.start_date <= date && date < block.end_date);

    const monthTitle = month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    return (
        <div
            className="availability-block-overlay"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !isSaving) onClose();
            }}
        >
            <section className="availability-block-modal" role="dialog" aria-modal="true" aria-labelledby="availability-block-title">
                <header className="availability-block-header">
                    <div>
                        <h2 id="availability-block-title">Room {room.room_number} Availability</h2>
                        <p>{room.name || 'Manage date blocks'} · Check-out dates are exclusive</p>
                    </div>
                    <button className="availability-block-close" type="button" onClick={onClose} disabled={isSaving} aria-label="Close calendar">
                        ×
                    </button>
                </header>

                {error && <div className="availability-block-message is-error" role="alert">{error}</div>}
                {notice && <div className="availability-block-message is-success" role="status">{notice}</div>}

                <div className="availability-block-content">
                    <div className="availability-block-calendar-panel">
                        <div className="availability-block-calendar-heading">
                            <button type="button" onClick={() => setMonth((date) => new Date(date.getFullYear(), date.getMonth() - 1, 1))} aria-label="Previous month">‹</button>
                            <h3>{monthTitle}</h3>
                            <button type="button" onClick={() => setMonth((date) => new Date(date.getFullYear(), date.getMonth() + 1, 1))} aria-label="Next month">›</button>
                        </div>
                        <div className="availability-block-calendar-grid" role="grid" aria-label={`${monthTitle} availability`}>
                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                                <span className="availability-block-weekday" key={day}>{day}</span>
                            ))}
                            {calendarDays.map((date, index) => {
                                if (!date) return <span className="availability-block-blank" key={`blank-${index}`} />;
                                const block = blockForDate(date);
                                const selected = form.start_date === date || form.end_date === date;
                                const inSelection = form.start_date && form.end_date && form.start_date < date && date < form.end_date;
                                return (
                                    <button
                                        type="button"
                                        key={date}
                                        className={[
                                            'availability-block-day',
                                            block ? 'is-blocked' : '',
                                            date === today ? 'is-today' : '',
                                            selected || inSelection ? 'is-selected' : '',
                                            date < today ? 'is-past' : '',
                                        ].filter(Boolean).join(' ')}
                                        onClick={() => selectCalendarDate(date)}
                                        aria-label={`${formatDate(date)}${block ? `, blocked: ${block.source}` : ', available'}`}
                                        title={block ? `${block.source.replace('_', ' ')}: ${block.notes || 'Blocked'}` : 'Available — click to select'}
                                    >
                                        <span>{Number(date.slice(-2))}</span>
                                        {block && <i />}
                                    </button>
                                );
                            })}
                        </div>
                        <div className="availability-block-legend">
                            <span><i className="legend-available" />Available</span>
                            <span><i className="legend-blocked" />Blocked</span>
                            <span><i className="legend-selected" />Selected dates</span>
                        </div>
                        <p className="availability-block-hint">Click an available date for check-in, then click a later date for exclusive check-out. Click a blocked date to edit its block.</p>
                    </div>

                    <div className="availability-block-form-panel">
                        <h3>{editingBlock ? 'Edit block' : 'Block dates'}</h3>
                        <form onSubmit={saveBlock}>
                            <div className="availability-block-date-fields">
                                <label>
                                    Check-in
                                    <input type="date" min={today} value={form.start_date} onChange={(event) => setForm((current) => ({ ...current, start_date: event.target.value }))} required />
                                </label>
                                <label>
                                    Check-out <small>(exclusive)</small>
                                    <input type="date" min={form.start_date || today} value={form.end_date} onChange={(event) => setForm((current) => ({ ...current, end_date: event.target.value }))} required />
                                </label>
                            </div>
                            <label>
                                Source
                                <select value={form.source} onChange={(event) => setForm((current) => ({ ...current, source: event.target.value }))}>
                                    {SOURCES.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}
                                </select>
                            </label>
                            <label>
                                External reference
                                <input type="text" maxLength={150} value={form.external_reference} onChange={(event) => setForm((current) => ({ ...current, external_reference: event.target.value }))} placeholder="Optional" />
                            </label>
                            <label>
                                Notes
                                <textarea rows={3} maxLength={60000} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional details" />
                            </label>
                            <div className="availability-block-form-actions">
                                {editingBlock && <button className="admin-secondary-btn" type="button" onClick={resetForm} disabled={isSaving}>Stop editing</button>}
                                <button className="admin-primary-btn" type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : editingBlock ? 'Save changes' : 'Block dates'}</button>
                            </div>
                        </form>

                        <div className="availability-block-list">
                            <h3>Existing blocks</h3>
                            {isLoading ? (
                                <p className="availability-block-empty">Loading blocks…</p>
                            ) : blocks.length === 0 ? (
                                <p className="availability-block-empty">No date blocks for this room.</p>
                            ) : (
                                blocks.map((block) => {
                                    const expired = block.status === 'active' && (block.is_expired || block.end_date <= today);
                                    const statusLabel = block.status === 'cancelled' ? 'Cancelled' : expired ? 'Expired · available' : 'Active';
                                    return (
                                        <article className={`availability-block-item ${expired || block.status === 'cancelled' ? 'is-inactive' : ''}`} key={block.id}>
                                            <div>
                                                <strong>{formatDate(block.start_date)} – {formatDate(block.end_date)}</strong>
                                                <span>{SOURCES.find((source) => source.value === block.source)?.label || block.source} · {statusLabel}</span>
                                                {block.external_reference && <small>Ref: {block.external_reference}</small>}
                                                {block.notes && <small>{block.notes}</small>}
                                            </div>
                                            {block.status === 'active' && (
                                                <div className="availability-block-item-actions">
                                                    <button type="button" onClick={() => editBlock(block)}>Edit</button>
                                                    <button type="button" onClick={() => cancelBlock(block)} disabled={isSaving}>Cancel</button>
                                                </div>
                                            )}
                                        </article>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
};

export default RoomAvailabilityCalendarModal;
