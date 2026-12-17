import 'package:supabase_flutter/supabase_flutter.dart';

class AuthRepository {
  SupabaseClient get _client => Supabase.instance.client;

  Session? get currentSession => _client.auth.currentSession;
  User? get currentUser => _client.auth.currentUser;

  Future<void> signIn({required String email, required String password}) {
    return _client.auth.signInWithPassword(
      email: email.trim(),
      password: password,
    );
  }

  Future<void> signOut() => _client.auth.signOut();

  Future<Map<String, dynamic>?> fetchMyProfile() async {
    final id = currentUser?.id;
    if (id == null) return null;
    return _client
        .from('profiles')
        .select('id, full_name, role, nis, nip, phone, school_id, is_active')
        .eq('id', id)
        .maybeSingle();
  }
}
