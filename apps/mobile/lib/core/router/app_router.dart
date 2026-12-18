import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../features/attendance/selfie_screen.dart';
import '../../features/attendance/success_screen.dart';
import '../../features/auth/login_screen.dart';
import '../../features/history/history_screen.dart';
import '../../features/home/home_screen.dart';
import '../../features/leave/leave_screen.dart';
import '../../features/profile/profile_screen.dart';
import '../../features/scan/scan_screen.dart';
import '../../features/shell/home_shell.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final router = GoRouter(
    initialLocation: '/',
    redirect: (context, state) {
      final loggedIn = Supabase.instance.client.auth.currentSession != null;
      final onLogin = state.matchedLocation == '/login';
      if (!loggedIn) return onLogin ? null : '/login';
      if (onLogin) return '/';
      // Rute sensitif wajib membawa data dari alur normal.
      if (state.matchedLocation == '/selfie') {
        final token = state.extra;
        if (token is! String || token.isEmpty) return '/scan';
      }
      if (state.matchedLocation == '/sukses' && state.extra is! Map) {
        return '/';
      }
      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: '/scan',
        builder: (context, state) => const ScanScreen(),
      ),
      GoRoute(
        path: '/selfie',
        builder: (context, state) =>
            SelfieScreen(token: (state.extra as String?) ?? ''),
      ),
      GoRoute(
        path: '/sukses',
        builder: (context, state) => SuccessScreen(
          result: ((state.extra as Map?) ?? const {}).cast<String, dynamic>(),
        ),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) =>
            HomeShell(navigationShell: navigationShell),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/',
                builder: (context, state) => const HomeScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/riwayat',
                builder: (context, state) => const HistoryScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/izin',
                builder: (context, state) => const LeaveScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/profil',
                builder: (context, state) => const ProfileScreen(),
              ),
            ],
          ),
        ],
      ),
    ],
  );

  final subscription = Supabase.instance.client.auth.onAuthStateChange
      .listen((_) => router.refresh());
  ref.onDispose(() {
    subscription.cancel();
    router.dispose();
  });
  return router;
});
