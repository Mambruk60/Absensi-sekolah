import 'package:flutter/material.dart';

/// Palet "School Blue" - dipakai konsisten di APK dan webapp.
abstract final class AppColors {
  static const primary = Color(0xFF2563EB);
  static const primaryDark = Color(0xFF1D4ED8);
  static const accent = Color(0xFFF59E0B);

  static const background = Color(0xFFF8FAFC);
  static const surface = Color(0xFFFFFFFF);
  static const textPrimary = Color(0xFF0F172A);
  static const textSecondary = Color(0xFF64748B);
  static const border = Color(0xFFE2E8F0);

  // Status kehadiran
  static const hadir = Color(0xFF10B981);
  static const terlambat = Color(0xFFF59E0B);
  static const izin = Color(0xFF3B82F6);
  static const sakit = Color(0xFF8B5CF6);
  static const alfa = Color(0xFFEF4444);

  static Color status(String value) => switch (value) {
        'hadir' => hadir,
        'terlambat' => terlambat,
        'izin' => izin,
        'sakit' => sakit,
        'alfa' => alfa,
        'pending' => terlambat,
        'approved' => hadir,
        'rejected' => alfa,
        _ => textSecondary,
      };
}
