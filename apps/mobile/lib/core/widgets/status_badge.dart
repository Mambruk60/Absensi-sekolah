import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

/// Badge berwarna untuk status kehadiran / permintaan.
class StatusBadge extends StatelessWidget {
  const StatusBadge({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final color = AppColors.status(status);
    final label = switch (status) {
      'hadir' => 'Hadir',
      'terlambat' => 'Terlambat',
      'izin' => 'Izin',
      'sakit' => 'Sakit',
      'alfa' => 'Alfa',
      'pending' => 'Menunggu',
      'approved' => 'Disetujui',
      'rejected' => 'Ditolak',
      _ => status,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        label,
        style:
            TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w700),
      ),
    );
  }
}
