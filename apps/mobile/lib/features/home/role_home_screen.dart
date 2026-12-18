import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/app_role.dart';
import '../auth/auth_providers.dart';
import '../auth/role_gate.dart';
import '../profile/profile_screen.dart';
import '../teacher/teacher_sessions_screen.dart';
import 'home_screen.dart';

/// Beranda sesuai role pemanggil:
/// siswa -> Absen QR, guru -> Absen Siswa, admin -> Profil.
class RoleHomeScreen extends ConsumerWidget {
  const RoleHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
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
        if (row == null) {
          return Scaffold(
            body: ProfileErrorView(
              error: 'Profil akun tidak ditemukan. Hubungi admin sekolah.',
              onRetry: () => ref.invalidate(myProfileProvider),
              onLogout: () => ref.read(authRepositoryProvider).signOut(),
            ),
          );
        }
        return switch (AppRole.fromProfile(row)) {
          AppRole.siswa => const HomeScreen(),
          AppRole.guru => const TeacherSessionsScreen(),
          AppRole.admin => const ProfileScreen(),
        };
      },
    );
  }
}
