import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/app_colors.dart';

class SuccessScreen extends StatelessWidget {
  const SuccessScreen({super.key, required this.result});

  final Map<String, dynamic> result;

  @override
  Widget build(BuildContext context) {
    final status = result['status'] as String? ?? '';
    final label = result['session_label'] as String? ?? 'Absensi';
    final color = AppColors.status(status);
    final statusLabel = switch (status) {
      'terlambat' => 'Terlambat',
      'hadir' => 'Hadir',
      _ => 'Tercatat',
    };
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              Center(
                child: Container(
                  width: 120,
                  height: 120,
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(Icons.check_rounded, size: 72, color: color),
                )
                    .animate()
                    .scale(
                        duration: 400.ms,
                        curve: Curves.easeOutBack,
                        begin: const Offset(0.4, 0.4))
                    .fadeIn(duration: 200.ms),
              ),
              const SizedBox(height: 24),
              Text(
                'Absensi Tercatat!',
                textAlign: TextAlign.center,
                style: textTheme.headlineSmall
                    ?.copyWith(fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              Text(
                '$statusLabel • $label',
                textAlign: TextAlign.center,
                style: textTheme.bodyMedium
                    ?.copyWith(color: AppColors.textSecondary),
              ),
              const Spacer(),
              FilledButton(
                onPressed: () => context.go('/'),
                child: const Text('Selesai'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
