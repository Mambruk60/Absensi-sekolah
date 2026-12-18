import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'auth_repository.dart';

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository();
});

/// UID pengguna yang sedang login; berubah setiap login/logout.
/// Provider data pengguna WAJIB watch ini agar cache tidak bocor
/// ke akun berikutnya di perangkat yang sama.
final authUidProvider = StreamProvider<String?>((ref) {
  return Supabase.instance.client.auth.onAuthStateChange
      .map((event) => event.session?.user.id);
});

/// Profil pengguna yang sedang login. Auto-dispose agar selalu
/// segar setiap kali layar dibuka ulang.
final myProfileProvider =
    FutureProvider.autoDispose<Map<String, dynamic>?>((ref) async {
  // Tunggu status auth pertama agar uid pasti terkini.
  await ref.watch(authUidProvider.future);
  return ref.watch(authRepositoryProvider).fetchMyProfile();
});
