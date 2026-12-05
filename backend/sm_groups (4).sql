-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Dec 04, 2026 at 01:25 PM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `sm_groups`
--

-- --------------------------------------------------------

--
-- Table structure for table `admin_users`
--

CREATE TABLE `admin_users` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('super_admin','admin','staff') NOT NULL DEFAULT 'admin',
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `last_login_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `admin_users`
--

INSERT INTO `admin_users` (`id`, `name`, `email`, `phone`, `password_hash`, `role`, `status`, `last_login_at`, `created_at`, `updated_at`) VALUES
(1, 'SM Group Admin', 'sriram8964@mountzion.ac.in', '+91 81481 65115', '$2y$10$ZhXuZqT54f0zk1RC95u5q.EUg/DuWrgKFhDXSm/wMlW6OWta/A1O6', 'admin', 'active', NULL, '2026-09-19 19:11:24', '2026-12-04 13:47:34');

-- --------------------------------------------------------

--
-- Table structure for table `amenities`
--

CREATE TABLE `amenities` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(100) NOT NULL,
  `icon` varchar(150) DEFAULT NULL,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `amenities`
--

INSERT INTO `amenities` (`id`, `name`, `icon`, `status`, `created_at`) VALUES
(1, 'Air Conditioner', 'ac', 'active', '2026-09-19 14:36:21'),
(2, 'Free WiFi', 'wifi', 'active', '2026-09-19 14:36:21'),
(3, 'TV', 'tv', 'active', '2026-09-19 14:36:21'),
(4, 'Hot Water', 'hot-water', 'active', '2026-09-19 14:36:21'),
(5, 'Attached Bathroom', 'bathroom', 'active', '2026-09-19 14:36:21'),
(6, 'Parking', 'parking', 'active', '2026-09-19 14:36:21'),
(7, 'Room Service', 'room-service', 'active', '2026-09-19 14:36:21'),
(8, '24/7 Reception', 'reception', 'active', '2026-09-19 14:36:21'),
(9, 'Power Backup', 'power-backup', 'active', '2026-09-19 14:36:21'),
(11, 'food', 'kettle', 'active', '2026-11-24 11:32:44');

-- --------------------------------------------------------

--
-- Table structure for table `bed_types`
--

CREATE TABLE `bed_types` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(100) NOT NULL,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `booking_activity_logs`
--

CREATE TABLE `booking_activity_logs` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `booking_id` bigint(20) UNSIGNED NOT NULL,
  `action` varchar(100) NOT NULL,
  `description` text DEFAULT NULL,
  `performed_by_admin_id` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `booking_activity_logs`
--

INSERT INTO `booking_activity_logs` (`id`, `booking_id`, `action`, `description`, `performed_by_admin_id`, `created_at`) VALUES
(1, 1, 'booking_created', 'Room booking created by customer.', NULL, '2026-12-04 13:43:53'),
(2, 1, 'razorpay_payment_verified', 'Razorpay payment captured and verified successfully. Payment ID: 1', NULL, '2026-12-04 13:44:35'),
(3, 2, 'admin_booking_created', 'Manual room booking created. Reference: SMB-20261204-F212589E; tariff/base amount: 1800.00; discount: 300.00; final amount: 1484.22; received: 1400.00; balance: 84.22; payment method: cash', 1, '2026-12-04 15:44:45');

-- --------------------------------------------------------

--
-- Table structure for table `booking_email_logs`
--

CREATE TABLE `booking_email_logs` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `booking_id` bigint(20) UNSIGNED NOT NULL,
  `recipient_email` varchar(255) NOT NULL,
  `recipient_type` enum('customer','admin') NOT NULL,
  `email_status` enum('pending','sent','failed') NOT NULL DEFAULT 'pending',
  `error_message` text DEFAULT NULL,
  `sent_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `booking_food_items`
--

CREATE TABLE `booking_food_items` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `booking_id` bigint(20) UNSIGNED NOT NULL,
  `food_item_id` bigint(20) UNSIGNED NOT NULL,
  `quantity` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `booking_food_packages`
--

CREATE TABLE `booking_food_packages` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `booking_id` bigint(20) UNSIGNED NOT NULL,
  `package_id` bigint(20) UNSIGNED NOT NULL,
  `quantity` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `booking_rooms`
--

CREATE TABLE `booking_rooms` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `booking_id` bigint(20) UNSIGNED NOT NULL,
  `room_id` bigint(20) UNSIGNED NOT NULL,
  `room_price_per_night` decimal(12,2) NOT NULL,
  `number_of_nights` int(10) UNSIGNED NOT NULL,
  `room_total` decimal(12,2) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `booking_rooms`
--

INSERT INTO `booking_rooms` (`id`, `booking_id`, `room_id`, `room_price_per_night`, `number_of_nights`, `room_total`, `created_at`) VALUES
(1, 1, 1, 1.00, 1, 1.00, '2026-12-04 13:43:53'),
(2, 2, 1, 1.00, 1, 1.00, '2026-12-04 15:44:45');

-- --------------------------------------------------------

--
-- Table structure for table `catering_lead_details`
--

CREATE TABLE `catering_lead_details` (
  `lead_id` bigint(20) UNSIGNED NOT NULL,
  `catering_package_id` bigint(20) UNSIGNED DEFAULT NULL,
  `event_type` varchar(100) DEFAULT NULL,
  `event_date` date DEFAULT NULL,
  `event_time` varchar(100) DEFAULT NULL,
  `guest_count` int(10) UNSIGNED DEFAULT NULL,
  `venue_address` text DEFAULT NULL,
  `estimated_amount` decimal(12,2) DEFAULT NULL,
  `other_requirements` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `catering_lead_items`
--

CREATE TABLE `catering_lead_items` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `lead_id` bigint(20) UNSIGNED NOT NULL,
  `food_item_id` bigint(20) UNSIGNED NOT NULL,
  `quantity` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `notes` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `catering_packages`
--

CREATE TABLE `catering_packages` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `description` text DEFAULT NULL,
  `rate` decimal(12,2) NOT NULL DEFAULT 0.00,
  `rate_unit` enum('per_person','per_plate','per_event','per_package') NOT NULL DEFAULT 'per_person',
  `gst_rate` decimal(5,2) NOT NULL DEFAULT 18.00,
  `price_includes_gst` tinyint(1) NOT NULL DEFAULT 1,
  `minimum_quantity` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `image_path` varchar(500) DEFAULT NULL,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `catering_package_items`
--

CREATE TABLE `catering_package_items` (
  `package_id` bigint(20) UNSIGNED NOT NULL,
  `food_item_id` bigint(20) UNSIGNED NOT NULL,
  `quantity` int(10) UNSIGNED NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `customers`
--

CREATE TABLE `customers` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `email` varchar(150) DEFAULT NULL,
  `phone` varchar(20) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `status` enum('active','inactive','blocked') NOT NULL DEFAULT 'active',
  `email_verified_at` datetime DEFAULT NULL,
  `phone_verified_at` datetime DEFAULT NULL,
  `last_login_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `customers`
--

INSERT INTO `customers` (`id`, `name`, `email`, `phone`, `password_hash`, `status`, `email_verified_at`, `phone_verified_at`, `last_login_at`, `created_at`, `updated_at`) VALUES
(1, 'Sriram Neelamegam', 'sriramneelamegam04@gmail.com', '9360552619', '$2y$10$89Po1ArHESVfWLIVflWZRumO9baS2MGtSEKEJIEWUgxluRhDu7g4S', 'active', NULL, NULL, '2026-12-04 13:43:49', '2026-12-04 13:43:43', '2026-12-04 13:43:49'),
(3, 'ramesh kumar', 'sxxxxxxxx4@mountzion.ac.in', '9876543210', '$2y$10$gTj5KNO2njrXOdOqbEilF.rKUkaG.tCgilEhplbMZDsFUNMsXy8A6', 'active', NULL, NULL, NULL, '2026-12-04 15:44:45', '2026-12-04 15:44:45');

-- --------------------------------------------------------

--
-- Table structure for table `customer_sessions`
--

CREATE TABLE `customer_sessions` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `customer_id` bigint(20) UNSIGNED NOT NULL,
  `refresh_token_hash` varchar(255) NOT NULL,
  `device_name` varchar(150) DEFAULT NULL,
  `ip_address` varchar(45) DEFAULT NULL,
  `user_agent` text DEFAULT NULL,
  `expires_at` datetime NOT NULL,
  `revoked_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `dining_lead_details`
--

CREATE TABLE `dining_lead_details` (
  `lead_id` bigint(20) UNSIGNED NOT NULL,
  `dining_package_id` bigint(20) UNSIGNED DEFAULT NULL,
  `meal_type` enum('lunch','dinner','breakfast','other') DEFAULT NULL,
  `dining_date` date DEFAULT NULL,
  `dining_time` varchar(100) DEFAULT NULL,
  `guest_count` int(10) UNSIGNED DEFAULT NULL,
  `other_requirements` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `dining_lead_items`
--

CREATE TABLE `dining_lead_items` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `lead_id` bigint(20) UNSIGNED NOT NULL,
  `food_item_id` bigint(20) UNSIGNED NOT NULL,
  `quantity` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `notes` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `dining_packages`
--

CREATE TABLE `dining_packages` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `description` text DEFAULT NULL,
  `meal_type` enum('lunch','dinner','breakfast','combo','other') NOT NULL,
  `image_path` varchar(500) DEFAULT NULL,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `dining_package_items`
--

CREATE TABLE `dining_package_items` (
  `package_id` bigint(20) UNSIGNED NOT NULL,
  `food_item_id` bigint(20) UNSIGNED NOT NULL,
  `quantity` int(10) UNSIGNED NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `food_categories`
--

CREATE TABLE `food_categories` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(100) NOT NULL,
  `description` varchar(500) DEFAULT NULL,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `food_categories`
--

INSERT INTO `food_categories` (`id`, `name`, `description`, `status`, `created_at`) VALUES
(1, 'Breakfast', 'Breakfast items', 'active', '2026-09-19 14:36:21'),
(2, 'Lunch', 'Lunch items', 'active', '2026-09-19 14:36:21'),
(3, 'Dinner', 'Dinner items', 'active', '2026-09-19 14:36:21'),
(4, 'Main Course', 'Main course dishes', 'active', '2026-09-19 14:36:21'),
(5, 'Starters', 'Starter dishes', 'active', '2026-09-19 14:36:21'),
(6, 'Desserts', 'Desserts', 'active', '2026-09-19 14:36:21'),
(7, 'Beverages', 'Drinks and beverages', 'active', '2026-09-19 14:36:21'),
(8, 'Rice', 'Rice based dishes', 'active', '2026-09-19 14:36:21'),
(9, 'Bread', 'Bread and roti items', 'active', '2026-09-19 14:36:21'),
(11, 'appetizer', NULL, 'active', '2026-11-24 11:58:24');

-- --------------------------------------------------------

--
-- Table structure for table `food_items`
--

CREATE TABLE `food_items` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `food_category_id` bigint(20) UNSIGNED DEFAULT NULL,
  `name` varchar(150) NOT NULL,
  `description` text DEFAULT NULL,
  `image_path` varchar(500) DEFAULT NULL,
  `food_type` enum('veg','non_veg','egg','vegan','other') NOT NULL DEFAULT 'veg',
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `halls`
--

CREATE TABLE `halls` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `hall_type_id` bigint(20) UNSIGNED DEFAULT NULL,
  `name` varchar(150) NOT NULL,
  `slug` varchar(180) NOT NULL,
  `description` text DEFAULT NULL,
  `capacity` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `area` varchar(100) DEFAULT NULL,
  `price_description` varchar(255) DEFAULT NULL,
  `status` enum('available','inactive','maintenance') NOT NULL DEFAULT 'available',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `hall_facilities`
--

CREATE TABLE `hall_facilities` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `hall_facilities`
--

INSERT INTO `hall_facilities` (`id`, `name`, `status`, `created_at`) VALUES
(1, 'Air Conditioning', 'active', '2026-09-19 14:36:21'),
(2, 'Parking', 'active', '2026-09-19 14:36:21'),
(3, 'Stage', 'active', '2026-09-19 14:36:21'),
(4, 'Dining Area', 'active', '2026-09-19 14:36:21'),
(5, 'Power Backup', 'active', '2026-09-19 14:36:21'),
(6, 'Sound System', 'active', '2026-09-19 14:36:21'),
(7, 'Projector', 'active', '2026-09-19 14:36:21'),
(8, 'Decoration Support', 'active', '2026-09-19 14:36:21'),
(9, 'Catering Support', 'active', '2026-09-19 14:36:21'),
(11, 'LED Projector', 'active', '2026-11-24 11:41:45');

-- --------------------------------------------------------

--
-- Table structure for table `hall_facility_map`
--

CREATE TABLE `hall_facility_map` (
  `hall_id` bigint(20) UNSIGNED NOT NULL,
  `facility_id` bigint(20) UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `hall_images`
--

CREATE TABLE `hall_images` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `hall_id` bigint(20) UNSIGNED NOT NULL,
  `image_path` varchar(500) NOT NULL,
  `alt_text` varchar(255) DEFAULT NULL,
  `is_primary` tinyint(1) NOT NULL DEFAULT 0,
  `sort_order` int(11) NOT NULL DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `hall_lead_details`
--

CREATE TABLE `hall_lead_details` (
  `lead_id` bigint(20) UNSIGNED NOT NULL,
  `hall_id` bigint(20) UNSIGNED DEFAULT NULL,
  `event_type` varchar(100) DEFAULT NULL,
  `event_date` date DEFAULT NULL,
  `event_time` varchar(100) DEFAULT NULL,
  `guest_count` int(10) UNSIGNED DEFAULT NULL,
  `food_required` tinyint(1) NOT NULL DEFAULT 0,
  `decoration_required` tinyint(1) NOT NULL DEFAULT 0,
  `other_requirements` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `hall_types`
--

CREATE TABLE `hall_types` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `slug` varchar(180) NOT NULL,
  `description` text DEFAULT NULL,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `leads`
--

CREATE TABLE `leads` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `lead_reference` varchar(50) NOT NULL,
  `domain` enum('hall','dining','catering') NOT NULL,
  `customer_name` varchar(150) NOT NULL,
  `customer_phone` varchar(20) NOT NULL,
  `customer_email` varchar(150) DEFAULT NULL,
  `event_date` date DEFAULT NULL,
  `guest_count` int(10) UNSIGNED DEFAULT NULL,
  `preferred_time` varchar(100) DEFAULT NULL,
  `requirement` text DEFAULT NULL,
  `status` enum('new','contacted','follow_up','converted','lost','cancelled') NOT NULL DEFAULT 'new',
  `estimated_amount` decimal(12,2) DEFAULT NULL,
  `converted_amount` decimal(12,2) DEFAULT NULL,
  `converted_at` datetime DEFAULT NULL,
  `source` enum('website','whatsapp','phone','admin','other') NOT NULL DEFAULT 'website',
  `assigned_admin_id` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `lead_notifications`
--

CREATE TABLE `lead_notifications` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `lead_id` bigint(20) UNSIGNED NOT NULL,
  `channel` enum('whatsapp','email') NOT NULL,
  `recipient` varchar(255) NOT NULL,
  `message` text NOT NULL,
  `status` enum('pending','sent','failed') NOT NULL DEFAULT 'pending',
  `provider_message_id` varchar(255) DEFAULT NULL,
  `error_message` text DEFAULT NULL,
  `sent_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `payments`
--

CREATE TABLE `payments` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `booking_id` bigint(20) UNSIGNED NOT NULL,
  `payment_gateway` enum('razorpay','manual') NOT NULL DEFAULT 'razorpay',
  `razorpay_order_id` varchar(150) DEFAULT NULL,
  `razorpay_payment_id` varchar(150) DEFAULT NULL,
  `razorpay_signature` varchar(500) DEFAULT NULL,
  `amount` decimal(12,2) NOT NULL,
  `currency` varchar(10) NOT NULL DEFAULT 'INR',
  `payment_status` enum('created','authorized','captured','failed','refunded') NOT NULL DEFAULT 'created',
  `payment_method` varchar(50) DEFAULT NULL,
  `gateway_response` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`gateway_response`)),
  `paid_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `payments`
--

INSERT INTO `payments` (`id`, `booking_id`, `payment_gateway`, `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`, `amount`, `currency`, `payment_status`, `payment_method`, `gateway_response`, `paid_at`, `created_at`, `updated_at`) VALUES
(1, 1, 'razorpay', 'order_U7tqFmYGnhLCsh', 'pay_U7tqhj4UX2OlL0', 'a0777c9d8029aacb8679b3326065d9dbbac51968755a2d5b28ba24be906a00d0', 1.00, 'INR', 'captured', 'upi', '{\"id\":\"pay_U7tqhj4UX2OlL0\",\"entity\":\"payment\",\"amount\":100,\"currency\":\"INR\",\"status\":\"captured\",\"order_id\":\"order_U7tqFmYGnhLCsh\",\"invoice_id\":null,\"international\":false,\"method\":\"upi\",\"amount_refunded\":0,\"refund_status\":null,\"captured\":true,\"description\":\"Room Booking (SMB-20261204-0ED1C769)\",\"card_id\":null,\"bank\":null,\"wallet\":null,\"vpa\":\"dheeransriram04@okicici\",\"email\":\"sriramneelamegam04@gmail.com\",\"contact\":\"+919360552619\",\"notes\":{\"booking_id\":\"1\",\"booking_reference\":\"SMB-20261204-0ED1C769\",\"customer_id\":\"1\"},\"fee\":0,\"tax\":0,\"error_code\":null,\"error_description\":null,\"error_source\":null,\"error_step\":null,\"error_reason\":null,\"acquirer_data\":{\"rrn\":\"633861740276\"},\"created_at\":1796372060,\"upi\":{\"payer_account_type\":\"bank_account\",\"vpa\":\"dheeransriram04@okicici\",\"flow\":\"intent\"}}', '2026-12-04 13:44:35', '2026-12-04 13:43:54', '2026-12-04 13:44:35');

-- --------------------------------------------------------

--
-- Table structure for table `rooms`
--

CREATE TABLE `rooms` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `room_type_id` bigint(20) UNSIGNED NOT NULL,
  `room_number` varchar(50) NOT NULL,
  `name` varchar(150) NOT NULL,
  `description` text DEFAULT NULL,
  `bed_count` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `guest_capacity` int(10) UNSIGNED NOT NULL DEFAULT 2,
  `price_per_night` decimal(12,2) NOT NULL DEFAULT 0.00,
  `gst_rate` decimal(5,2) NOT NULL DEFAULT 18.00,
  `price_includes_gst` tinyint(1) NOT NULL DEFAULT 1,
  `discount_type` enum('none','percentage','fixed') NOT NULL DEFAULT 'none',
  `discount_value` decimal(12,2) NOT NULL DEFAULT 0.00,
  `status` enum('available','maintenance','inactive') NOT NULL DEFAULT 'available',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `rooms`
--

INSERT INTO `rooms` (`id`, `room_type_id`, `room_number`, `name`, `description`, `bed_count`, `guest_capacity`, `price_per_night`, `gst_rate`, `price_includes_gst`, `discount_type`, `discount_value`, `status`, `created_at`, `updated_at`) VALUES
(1, 1, '104', 'Deluxe Room 04', NULL, 1, 2, 1800.00, 10.00, 1, 'none', 0.00, 'available', '2026-12-04 13:29:06', '2026-12-04 15:57:06');

-- --------------------------------------------------------

--
-- Table structure for table `room_amenities`
--

CREATE TABLE `room_amenities` (
  `room_id` bigint(20) UNSIGNED NOT NULL,
  `amenity_id` bigint(20) UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `room_amenities`
--

INSERT INTO `room_amenities` (`room_id`, `amenity_id`) VALUES
(1, 8);

-- --------------------------------------------------------

--
-- Table structure for table `room_availability_blocks`
--

CREATE TABLE `room_availability_blocks` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `room_id` bigint(20) UNSIGNED NOT NULL,
  `start_date` date NOT NULL,
  `end_date` date NOT NULL,
  `source` enum('agoda','booking_com','other','maintenance','manual') NOT NULL DEFAULT 'manual',
  `external_reference` varchar(150) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `status` enum('active','cancelled') NOT NULL DEFAULT 'active',
  `created_by_admin_id` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `room_beds`
--

CREATE TABLE `room_beds` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `room_id` bigint(20) UNSIGNED NOT NULL,
  `bed_type_id` bigint(20) UNSIGNED NOT NULL,
  `bed_number` int(10) UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `room_bookings`
--

CREATE TABLE `room_bookings` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `booking_reference` varchar(50) NOT NULL,
  `customer_id` bigint(20) UNSIGNED NOT NULL,
  `booking_source` enum('online','admin_manual') NOT NULL DEFAULT 'online',
  `created_by_admin_id` bigint(20) UNSIGNED DEFAULT NULL,
  `check_in_date` date NOT NULL,
  `check_out_date` date NOT NULL,
  `total_guests` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `special_request` text DEFAULT NULL,
  `room_subtotal` decimal(12,2) NOT NULL DEFAULT 0.00,
  `gst_rate` decimal(5,2) NOT NULL DEFAULT 18.00,
  `gst_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `total_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `payment_status` enum('pending','partial','paid','failed','refunded') NOT NULL DEFAULT 'pending',
  `booking_status` enum('pending','confirmed','checked_in','checked_out','cancelled','no_show') NOT NULL DEFAULT 'pending',
  `booking_expires_at` datetime DEFAULT NULL,
  `cancellation_reason` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `gross_room_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `discount_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `discount_type` enum('none','percentage','fixed') NOT NULL DEFAULT 'none',
  `discount_value` decimal(12,2) NOT NULL DEFAULT 0.00,
  `amount_received` decimal(12,2) NOT NULL DEFAULT 0.00,
  `balance_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `manual_payment_method` varchar(50) DEFAULT NULL,
  `discount_reason` varchar(500) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `room_bookings`
--

INSERT INTO `room_bookings` (`id`, `booking_reference`, `customer_id`, `booking_source`, `created_by_admin_id`, `check_in_date`, `check_out_date`, `total_guests`, `special_request`, `room_subtotal`, `gst_rate`, `gst_amount`, `total_amount`, `payment_status`, `booking_status`, `booking_expires_at`, `cancellation_reason`, `created_at`, `updated_at`, `gross_room_amount`, `discount_amount`, `discount_type`, `discount_value`, `amount_received`, `balance_amount`, `manual_payment_method`, `discount_reason`) VALUES
(1, 'SMB-20261204-0ED1C769', 1, 'online', NULL, '2026-12-04', '2026-12-05', 1, NULL, 0.95, 5.26, 0.05, 1.00, 'paid', 'confirmed', NULL, NULL, '2026-12-04 13:43:53', '2026-12-04 13:44:35', 1.00, 0.00, 'none', 0.00, 0.00, 0.00, NULL, NULL),
(2, 'SMB-20261204-F212589E', 3, 'admin_manual', 1, '2026-12-06', '2026-12-07', 2, NULL, 1410.05, 5.26, 74.17, 1484.22, 'partial', 'confirmed', NULL, NULL, '2026-12-04 15:44:45', '2026-12-04 15:44:45', 1800.00, 300.00, '', 300.00, 1400.00, 84.22, 'cash', NULL);

-- --------------------------------------------------------

--
-- Table structure for table `room_food_packages`
--

CREATE TABLE `room_food_packages` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `description` text DEFAULT NULL,
  `meal_type` enum('breakfast','lunch','dinner','combo','other') NOT NULL DEFAULT 'combo',
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `room_food_package_items`
--

CREATE TABLE `room_food_package_items` (
  `package_id` bigint(20) UNSIGNED NOT NULL,
  `food_item_id` bigint(20) UNSIGNED NOT NULL,
  `quantity` int(10) UNSIGNED NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `room_images`
--

CREATE TABLE `room_images` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `room_id` bigint(20) UNSIGNED NOT NULL,
  `image_path` varchar(500) NOT NULL,
  `alt_text` varchar(255) DEFAULT NULL,
  `is_primary` tinyint(1) NOT NULL DEFAULT 0,
  `sort_order` int(11) NOT NULL DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `room_images`
--

INSERT INTO `room_images` (`id`, `room_id`, `image_path`, `alt_text`, `is_primary`, `sort_order`, `created_at`) VALUES
(2, 1, 'uploads/rooms/1/image/c9a2a55e07c522f5d6670e12c8c9eea5.png', 'logo.png', 0, 0, '2026-12-04 15:54:09'),
(3, 1, 'uploads/rooms/1/image/f348bbf009fc31444ff5908b2b141127.png', 'logo.png', 1, 0, '2026-12-04 15:57:06');

-- --------------------------------------------------------

--
-- Table structure for table `room_types`
--

CREATE TABLE `room_types` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `slug` varchar(180) NOT NULL,
  `short_description` varchar(500) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `default_bed_count` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `default_guest_capacity` int(10) UNSIGNED NOT NULL DEFAULT 2,
  `status` enum('active','inactive') NOT NULL DEFAULT 'active',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `room_types`
--

INSERT INTO `room_types` (`id`, `name`, `slug`, `short_description`, `description`, `default_bed_count`, `default_guest_capacity`, `status`, `created_at`, `updated_at`) VALUES
(1, 'Deluxe Double Room AC', 'deluxe-double-room-ac', NULL, 'A Deluxe Double Room (AC) is an upgraded hotel room designed for two guests that combines extra space and furnishings with climate-controlled air conditioning. It offers a step up in comfort and amenities compared to a standard room.', 1, 2, 'active', '2026-12-01 12:38:02', '2026-12-01 13:13:23'),
(2, 'Executive room', 'executive-room', NULL, '', 1, 2, 'active', '2026-12-01 12:42:49', '2026-12-01 13:13:23');

-- --------------------------------------------------------

--
-- Table structure for table `settings`
--

CREATE TABLE `settings` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `setting_key` varchar(150) NOT NULL,
  `setting_value` text DEFAULT NULL,
  `setting_type` enum('string','number','boolean','json') NOT NULL DEFAULT 'string',
  `description` varchar(500) DEFAULT NULL,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `settings`
--

INSERT INTO `settings` (`id`, `setting_key`, `setting_value`, `setting_type`, `description`, `updated_at`) VALUES
(1, 'default_gst_rate', '18', 'number', 'Default GST percentage', '2026-09-19 14:36:21'),
(2, 'room_price_includes_gst', '1', 'boolean', 'Room tariff is GST inclusive', '2026-09-19 14:36:21'),
(3, 'currency', 'INR', 'string', 'System currency', '2026-09-19 14:36:21'),
(4, 'currency_symbol', '₹', 'string', 'Currency symbol', '2026-09-19 14:36:21');

-- --------------------------------------------------------

--
-- Table structure for table `vw_monthly_lead_conversion`
--

CREATE TABLE `vw_monthly_lead_conversion` (
  `lead_month` varchar(7) DEFAULT NULL,
  `domain` enum('hall','dining','catering') DEFAULT NULL,
  `total_leads` bigint(21) DEFAULT NULL,
  `converted_leads` decimal(22,0) DEFAULT NULL,
  `converted_revenue` decimal(34,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `vw_monthly_room_revenue`
--

CREATE TABLE `vw_monthly_room_revenue` (
  `revenue_month` varchar(7) DEFAULT NULL,
  `total_bookings` bigint(21) DEFAULT NULL,
  `revenue` decimal(34,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `vw_room_revenue`
--

CREATE TABLE `vw_room_revenue` (
  `total_bookings` bigint(21) DEFAULT NULL,
  `total_booking_value` decimal(34,2) DEFAULT NULL,
  `paid_revenue` decimal(34,2) DEFAULT NULL,
  `pending_amount` decimal(34,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Indexes for dumped tables
--

--
-- Indexes for table `admin_users`
--
ALTER TABLE `admin_users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_admin_users_email` (`email`);

--
-- Indexes for table `amenities`
--
ALTER TABLE `amenities`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `bed_types`
--
ALTER TABLE `bed_types`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_bed_types_name` (`name`);

--
-- Indexes for table `booking_activity_logs`
--
ALTER TABLE `booking_activity_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_booking_activity_booking` (`booking_id`),
  ADD KEY `fk_booking_activity_admin` (`performed_by_admin_id`);

--
-- Indexes for table `booking_email_logs`
--
ALTER TABLE `booking_email_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_booking_email_booking` (`booking_id`);

--
-- Indexes for table `booking_food_items`
--
ALTER TABLE `booking_food_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_booking_food_items_booking` (`booking_id`),
  ADD KEY `fk_booking_food_items_food` (`food_item_id`);

--
-- Indexes for table `booking_food_packages`
--
ALTER TABLE `booking_food_packages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_booking_food_packages_booking` (`booking_id`),
  ADD KEY `fk_booking_food_packages_package` (`package_id`);

--
-- Indexes for table `booking_rooms`
--
ALTER TABLE `booking_rooms`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_booking_rooms_booking` (`booking_id`),
  ADD KEY `fk_booking_rooms_room` (`room_id`);

--
-- Indexes for table `catering_lead_details`
--
ALTER TABLE `catering_lead_details`
  ADD PRIMARY KEY (`lead_id`),
  ADD KEY `fk_catering_lead_details_package` (`catering_package_id`);

--
-- Indexes for table `catering_lead_items`
--
ALTER TABLE `catering_lead_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_catering_lead_items_lead` (`lead_id`),
  ADD KEY `fk_catering_lead_items_food` (`food_item_id`);

--
-- Indexes for table `catering_packages`
--
ALTER TABLE `catering_packages`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `catering_package_items`
--
ALTER TABLE `catering_package_items`
  ADD PRIMARY KEY (`package_id`,`food_item_id`),
  ADD KEY `fk_catering_package_items_food` (`food_item_id`);

--
-- Indexes for table `customers`
--
ALTER TABLE `customers`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_customers_phone` (`phone`);

--
-- Indexes for table `customer_sessions`
--
ALTER TABLE `customer_sessions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_customer_sessions_customer` (`customer_id`);

--
-- Indexes for table `dining_lead_details`
--
ALTER TABLE `dining_lead_details`
  ADD PRIMARY KEY (`lead_id`),
  ADD KEY `fk_dining_lead_details_package` (`dining_package_id`);

--
-- Indexes for table `dining_lead_items`
--
ALTER TABLE `dining_lead_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_dining_lead_items_lead` (`lead_id`),
  ADD KEY `fk_dining_lead_items_food` (`food_item_id`);

--
-- Indexes for table `dining_packages`
--
ALTER TABLE `dining_packages`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `dining_package_items`
--
ALTER TABLE `dining_package_items`
  ADD PRIMARY KEY (`package_id`,`food_item_id`),
  ADD KEY `fk_dining_package_items_food` (`food_item_id`);

--
-- Indexes for table `food_categories`
--
ALTER TABLE `food_categories`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_food_categories_name` (`name`);

--
-- Indexes for table `food_items`
--
ALTER TABLE `food_items`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `halls`
--
ALTER TABLE `halls`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_halls_slug` (`slug`),
  ADD KEY `fk_halls_hall_type` (`hall_type_id`);

--
-- Indexes for table `hall_facilities`
--
ALTER TABLE `hall_facilities`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `hall_facility_map`
--
ALTER TABLE `hall_facility_map`
  ADD PRIMARY KEY (`hall_id`,`facility_id`),
  ADD KEY `fk_hall_facility_map_facility` (`facility_id`);

--
-- Indexes for table `hall_images`
--
ALTER TABLE `hall_images`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_hall_images_hall` (`hall_id`);

--
-- Indexes for table `hall_lead_details`
--
ALTER TABLE `hall_lead_details`
  ADD PRIMARY KEY (`lead_id`),
  ADD KEY `fk_hall_lead_details_hall` (`hall_id`);

--
-- Indexes for table `hall_types`
--
ALTER TABLE `hall_types`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_hall_types_slug` (`slug`);

--
-- Indexes for table `leads`
--
ALTER TABLE `leads`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_leads_reference` (`lead_reference`),
  ADD KEY `fk_leads_admin` (`assigned_admin_id`);

--
-- Indexes for table `lead_notifications`
--
ALTER TABLE `lead_notifications`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_lead_notifications_lead` (`lead_id`);

--
-- Indexes for table `payments`
--
ALTER TABLE `payments`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_payments_booking` (`booking_id`);

--
-- Indexes for table `rooms`
--
ALTER TABLE `rooms`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_rooms_room_number` (`room_number`),
  ADD KEY `fk_rooms_room_type` (`room_type_id`);

--
-- Indexes for table `room_amenities`
--
ALTER TABLE `room_amenities`
  ADD PRIMARY KEY (`room_id`,`amenity_id`),
  ADD KEY `fk_room_amenities_amenity` (`amenity_id`);

--
-- Indexes for table `room_availability_blocks`
--
ALTER TABLE `room_availability_blocks`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_room_blocks_room` (`room_id`),
  ADD KEY `fk_room_blocks_admin` (`created_by_admin_id`);

--
-- Indexes for table `room_beds`
--
ALTER TABLE `room_beds`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_room_bed_number` (`room_id`,`bed_number`),
  ADD KEY `fk_room_beds_type` (`bed_type_id`);

--
-- Indexes for table `room_bookings`
--
ALTER TABLE `room_bookings`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_room_bookings_reference` (`booking_reference`),
  ADD KEY `fk_room_bookings_customer` (`customer_id`),
  ADD KEY `fk_room_bookings_admin` (`created_by_admin_id`);

--
-- Indexes for table `room_food_packages`
--
ALTER TABLE `room_food_packages`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `room_food_package_items`
--
ALTER TABLE `room_food_package_items`
  ADD PRIMARY KEY (`package_id`,`food_item_id`),
  ADD KEY `fk_room_food_items_food` (`food_item_id`);

--
-- Indexes for table `room_images`
--
ALTER TABLE `room_images`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_room_images_room` (`room_id`);

--
-- Indexes for table `room_types`
--
ALTER TABLE `room_types`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_room_types_slug` (`slug`);

--
-- Indexes for table `settings`
--
ALTER TABLE `settings`
  ADD PRIMARY KEY (`id`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `admin_users`
--
ALTER TABLE `admin_users`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `amenities`
--
ALTER TABLE `amenities`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=12;

--
-- AUTO_INCREMENT for table `bed_types`
--
ALTER TABLE `bed_types`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `booking_activity_logs`
--
ALTER TABLE `booking_activity_logs`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `booking_email_logs`
--
ALTER TABLE `booking_email_logs`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `booking_food_items`
--
ALTER TABLE `booking_food_items`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `booking_food_packages`
--
ALTER TABLE `booking_food_packages`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `booking_rooms`
--
ALTER TABLE `booking_rooms`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `catering_lead_items`
--
ALTER TABLE `catering_lead_items`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `catering_packages`
--
ALTER TABLE `catering_packages`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `customers`
--
ALTER TABLE `customers`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `customer_sessions`
--
ALTER TABLE `customer_sessions`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `dining_lead_items`
--
ALTER TABLE `dining_lead_items`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `dining_packages`
--
ALTER TABLE `dining_packages`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `food_categories`
--
ALTER TABLE `food_categories`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=12;

--
-- AUTO_INCREMENT for table `food_items`
--
ALTER TABLE `food_items`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `halls`
--
ALTER TABLE `halls`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `hall_facilities`
--
ALTER TABLE `hall_facilities`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=12;

--
-- AUTO_INCREMENT for table `hall_images`
--
ALTER TABLE `hall_images`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `hall_types`
--
ALTER TABLE `hall_types`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `leads`
--
ALTER TABLE `leads`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `lead_notifications`
--
ALTER TABLE `lead_notifications`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `payments`
--
ALTER TABLE `payments`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `rooms`
--
ALTER TABLE `rooms`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `room_availability_blocks`
--
ALTER TABLE `room_availability_blocks`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `room_beds`
--
ALTER TABLE `room_beds`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `room_bookings`
--
ALTER TABLE `room_bookings`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `room_food_packages`
--
ALTER TABLE `room_food_packages`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `room_images`
--
ALTER TABLE `room_images`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `room_types`
--
ALTER TABLE `room_types`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `settings`
--
ALTER TABLE `settings`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `booking_activity_logs`
--
ALTER TABLE `booking_activity_logs`
  ADD CONSTRAINT `fk_booking_activity_admin` FOREIGN KEY (`performed_by_admin_id`) REFERENCES `admin_users` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_booking_activity_booking` FOREIGN KEY (`booking_id`) REFERENCES `room_bookings` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `booking_email_logs`
--
ALTER TABLE `booking_email_logs`
  ADD CONSTRAINT `fk_booking_email_booking` FOREIGN KEY (`booking_id`) REFERENCES `room_bookings` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `booking_food_items`
--
ALTER TABLE `booking_food_items`
  ADD CONSTRAINT `fk_booking_food_items_booking` FOREIGN KEY (`booking_id`) REFERENCES `room_bookings` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_booking_food_items_food` FOREIGN KEY (`food_item_id`) REFERENCES `food_items` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `booking_food_packages`
--
ALTER TABLE `booking_food_packages`
  ADD CONSTRAINT `fk_booking_food_packages_booking` FOREIGN KEY (`booking_id`) REFERENCES `room_bookings` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_booking_food_packages_package` FOREIGN KEY (`package_id`) REFERENCES `room_food_packages` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `booking_rooms`
--
ALTER TABLE `booking_rooms`
  ADD CONSTRAINT `fk_booking_rooms_booking` FOREIGN KEY (`booking_id`) REFERENCES `room_bookings` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_booking_rooms_room` FOREIGN KEY (`room_id`) REFERENCES `rooms` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `catering_lead_details`
--
ALTER TABLE `catering_lead_details`
  ADD CONSTRAINT `fk_catering_lead_details_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_catering_lead_details_package` FOREIGN KEY (`catering_package_id`) REFERENCES `catering_packages` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `catering_lead_items`
--
ALTER TABLE `catering_lead_items`
  ADD CONSTRAINT `fk_catering_lead_items_food` FOREIGN KEY (`food_item_id`) REFERENCES `food_items` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_catering_lead_items_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `catering_package_items`
--
ALTER TABLE `catering_package_items`
  ADD CONSTRAINT `fk_catering_package_items_food` FOREIGN KEY (`food_item_id`) REFERENCES `food_items` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_catering_package_items_package` FOREIGN KEY (`package_id`) REFERENCES `catering_packages` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `customer_sessions`
--
ALTER TABLE `customer_sessions`
  ADD CONSTRAINT `fk_customer_sessions_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `dining_lead_details`
--
ALTER TABLE `dining_lead_details`
  ADD CONSTRAINT `fk_dining_lead_details_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_dining_lead_details_package` FOREIGN KEY (`dining_package_id`) REFERENCES `dining_packages` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `dining_lead_items`
--
ALTER TABLE `dining_lead_items`
  ADD CONSTRAINT `fk_dining_lead_items_food` FOREIGN KEY (`food_item_id`) REFERENCES `food_items` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_dining_lead_items_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `dining_package_items`
--
ALTER TABLE `dining_package_items`
  ADD CONSTRAINT `fk_dining_package_items_food` FOREIGN KEY (`food_item_id`) REFERENCES `food_items` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_dining_package_items_package` FOREIGN KEY (`package_id`) REFERENCES `dining_packages` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `halls`
--
ALTER TABLE `halls`
  ADD CONSTRAINT `fk_halls_hall_type` FOREIGN KEY (`hall_type_id`) REFERENCES `hall_types` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `hall_facility_map`
--
ALTER TABLE `hall_facility_map`
  ADD CONSTRAINT `fk_hall_facility_map_facility` FOREIGN KEY (`facility_id`) REFERENCES `hall_facilities` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_hall_facility_map_hall` FOREIGN KEY (`hall_id`) REFERENCES `halls` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `hall_images`
--
ALTER TABLE `hall_images`
  ADD CONSTRAINT `fk_hall_images_hall` FOREIGN KEY (`hall_id`) REFERENCES `halls` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `hall_lead_details`
--
ALTER TABLE `hall_lead_details`
  ADD CONSTRAINT `fk_hall_lead_details_hall` FOREIGN KEY (`hall_id`) REFERENCES `halls` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_hall_lead_details_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `leads`
--
ALTER TABLE `leads`
  ADD CONSTRAINT `fk_leads_admin` FOREIGN KEY (`assigned_admin_id`) REFERENCES `admin_users` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `lead_notifications`
--
ALTER TABLE `lead_notifications`
  ADD CONSTRAINT `fk_lead_notifications_lead` FOREIGN KEY (`lead_id`) REFERENCES `leads` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `payments`
--
ALTER TABLE `payments`
  ADD CONSTRAINT `fk_payments_booking` FOREIGN KEY (`booking_id`) REFERENCES `room_bookings` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `rooms`
--
ALTER TABLE `rooms`
  ADD CONSTRAINT `fk_rooms_room_type` FOREIGN KEY (`room_type_id`) REFERENCES `room_types` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `room_amenities`
--
ALTER TABLE `room_amenities`
  ADD CONSTRAINT `fk_room_amenities_amenity` FOREIGN KEY (`amenity_id`) REFERENCES `amenities` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_room_amenities_room` FOREIGN KEY (`room_id`) REFERENCES `rooms` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `room_availability_blocks`
--
ALTER TABLE `room_availability_blocks`
  ADD CONSTRAINT `fk_room_blocks_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admin_users` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_room_blocks_room` FOREIGN KEY (`room_id`) REFERENCES `rooms` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `room_beds`
--
ALTER TABLE `room_beds`
  ADD CONSTRAINT `fk_room_beds_room` FOREIGN KEY (`room_id`) REFERENCES `rooms` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_room_beds_type` FOREIGN KEY (`bed_type_id`) REFERENCES `bed_types` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `room_bookings`
--
ALTER TABLE `room_bookings`
  ADD CONSTRAINT `fk_room_bookings_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `admin_users` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_room_bookings_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `room_food_package_items`
--
ALTER TABLE `room_food_package_items`
  ADD CONSTRAINT `fk_room_food_items_food` FOREIGN KEY (`food_item_id`) REFERENCES `food_items` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_room_food_items_package` FOREIGN KEY (`package_id`) REFERENCES `room_food_packages` (`id`) ON UPDATE CASCADE;

--
-- Constraints for table `room_images`
--
ALTER TABLE `room_images`
  ADD CONSTRAINT `fk_room_images_room` FOREIGN KEY (`room_id`) REFERENCES `rooms` (`id`) ON UPDATE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
