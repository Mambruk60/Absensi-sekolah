import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/app_colors.dart';
import 'app_role.dart';
import 'auth_providers.dart';

/// Membatasi layar ke role tertentu. Bila role tidak diizinkan,
/// pengguna dikembalikan ke beranda sesuai rolenya.
class RoleGate extends ConsumerStatefulWidget {
  const RoleGate({super.key, required this.allowed, required this.child});

  final Set<AppRole> allowed;
  final Widget child;

  @override
  ConsumerState<RoleGate> createState() => _RoleGateState();
}

class _RoleGateState extends ConsumerState<RoleGate> {
  bool _redirectScheduled = false;

  void _backHome() {
    if (_redirectScheduled) return;
    _redirectScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.go('/');
    });
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(myProfileProvider);

    return profile.when(
      loading: () =>
          const Scaffold(body: Center(child: CircularProgressIndicator())),
      error: (e, _) => Scaffold(
        body: ProfileErrorView(
          error: e,
          onRetry: () => ref.invalidate(myProfileProvider),
          onLogout: () => ref.read(authRepositoryProvider).signOut(),
        ),
      ),
      data: (row) {
        final role = row == null ? null : AppRole.fromProfile(row);
        if (role == null) {
          return Scaffold(
            body: ProfileErrorView(
              error: 'Profil akun tidak ditemukan. Hubungi admin sekolah.',
              onRetry: () => ref.invalidate(myProfileProvider),
              onLogout: () => ref.read(authRepositoryProvider).signOut(),
            ),
          );
        }
        if (!widget.allowed.contains(role)) {
          _backHome();
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }
        return widget.child;
      },
    );
  }
}

/// Tampilan error profil standar (dipakai shell, gate, dan beranda).
class ProfileErrorView extends StatelessWidget {
  const ProfileErrorView({
    super.key,
    required this.error,
    required this.onRetry,
    required this.onLogout,
  });

  final Object error;
  final VoidCallback onRetry;
  final VoidCallback onLogout;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Icon(Icons.error_outline, size: 48, color: AppColors.alfa),
              const SizedBox(height: 12),
              const Text(
                'Gagal memuat profil',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              Text(
                '$error',
                textAlign: TextAlign.center,
                style: const TextStyle(color: AppColors.textSecondary),
              ),
              const SizedBox(height: 20),
              FilledButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: const Text('Coba Lagi'),
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: onLogout,
                icon: const Icon(Icons.logout),
                label: const Text('Keluar'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
