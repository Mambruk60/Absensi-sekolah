import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'auth_repository.dart';

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository();
});

/// Profil pengguna yang sedang login. Auto-dispose agar selalu
/// segar setiap kali layar dibuka ulang.
final myProfileProvider =
    FutureProvider.autoDispose<Map<String, dynamic>?>((ref) async {
  return ref.watch(authRepositoryProvider).fetchMyProfile();
});
