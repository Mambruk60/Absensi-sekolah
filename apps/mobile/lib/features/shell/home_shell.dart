import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../auth/app_role.dart';
import '../auth/auth_providers.dart';
import '../auth/role_gate.dart';

class _ShellTab {
  const _ShellTab({
    required this.branch,
    required this.label,
    required this.icon,
    required this.selectedIcon,
  });

  final int branch;
  final String label;
  final IconData icon;
  final IconData selectedIcon;
}

/// Indeks cabang StatefulShellRoute: 0 '/', 1 '/riwayat', 2 '/izin', 3 '/profil'.
List<_ShellTab> _tabsFor(AppRole role) => switch (role) {
  AppRole.siswa => const [
    _ShellTab(
      branch: 0,
      label: 'Absen',
      icon: Icons.qr_code_scanner_outlined,
      selectedIcon: Icons.qr_code_scanner,
    ),
    _ShellTab(
      branch: 1,
      label: 'Riwayat',
      icon: Icons.history_outlined,
      selectedIcon: Icons.history,
    ),
    _ShellTab(
      branch: 2,
      label: 'Izin',
      icon: Icons.event_note_outlined,
      selectedIcon: Icons.event_note,
    ),
    _ShellTab(
      branch: 3,
      label: 'Profil',
      icon: Icons.person_outline,
      selectedIcon: Icons.person,
    ),
  ],
  AppRole.guru => const [
    _ShellTab(
      branch: 0,
      label: 'Absen Siswa',
      icon: Icons.fact_check_outlined,
      selectedIcon: Icons.fact_check,
    ),
    _ShellTab(
      branch: 2,
      label: 'Izin',
      icon: Icons.event_note_outlined,
      selectedIcon: Icons.event_note,
    ),
    _ShellTab(
      branch: 3,
      label: 'Profil',
      icon: Icons.person_outline,
      selectedIcon: Icons.person,
    ),
  ],
  AppRole.admin => const [
    _ShellTab(
      branch: 0,
      label: 'Profil',
      icon: Icons.person_outline,
      selectedIcon: Icons.person,
    ),
  ],
};

class HomeShell extends ConsumerWidget {
  const HomeShell({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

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
        final tabs = _tabsFor(AppRole.fromProfile(row));
        var selected = tabs.indexWhere(
          (t) => t.branch == navigationShell.currentIndex,
        );
        if (selected < 0) selected = 0;

        return Scaffold(
          body: navigationShell,
          bottomNavigationBar: NavigationBar(
            selectedIndex: selected,
            onDestinationSelected: (index) {
              final branch = tabs[index].branch;
              navigationShell.goBranch(
                branch,
                initialLocation: branch == navigationShell.currentIndex,
              );
            },
            destinations: [
              for (final tab in tabs)
                NavigationDestination(
                  icon: Icon(tab.icon),
                  selectedIcon: Icon(tab.selectedIcon),
                  label: tab.label,
                ),
            ],
          ),
        );
      },
    );
  }
}
