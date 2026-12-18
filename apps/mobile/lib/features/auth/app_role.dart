/// Peran pengguna dari `profiles.role`.
enum AppRole {
  siswa,
  guru,
  admin;

  static AppRole fromProfile(Map<String, dynamic> profile) {
    return switch (profile['role']) {
      'guru' => AppRole.guru,
      'admin' => AppRole.admin,
      _ => AppRole.siswa,
    };
  }

  String get label => switch (this) {
    AppRole.admin => 'Admin Sekolah',
    AppRole.guru => 'Guru',
    AppRole.siswa => 'Siswa',
  };
}
