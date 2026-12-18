export type Role = "admin" | "guru" | "siswa";

export type AttendanceStatus = "hadir" | "terlambat" | "izin" | "sakit" | "alfa";

export type RequestStatus = "pending" | "approved" | "rejected";

export interface Profile {
  id: string;
  school_id: string | null;
  role: Role;
  full_name: string;
  nis: string | null;
  nip: string | null;
  phone: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface School {
  id: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  radius_m: number;
  timezone: string;
  checkin_start: string;
  checkin_late: string;
  checkin_close: string;
  checkout_start: string;
  checkout_end: string;
}

export interface ClassRow {
  id: string;
  school_id: string;
  name: string;
  grade: number | null;
  homeroom_teacher_id: string | null;
  academic_year: string;
}

export interface Subject {
  id: string;
  school_id: string;
  name: string;
  code: string | null;
}

export interface AttendanceSession {
  id: string;
  school_id: string;
  type: "gerbang" | "mapel";
  label: string;
  class_id: string | null;
  class_ids?: string[] | null;
  subject_id: string | null;
  teacher_id: string | null;
  semester_id?: string | null;
  schedule_id?: string | null;
  direction?: "masuk" | "pulang" | null;
  session_date: string;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  created_at: string;
}

export interface AttendanceRecord {
  id: string;
  session_id: string;
  student_id: string;
  status: AttendanceStatus;
  method: "qr" | "manual";
  checked_at: string;
  distance_m: number | null;
  selfie_path: string | null;
  notes: string | null;
}

export interface LeaveRequest {
  id: string;
  student_id: string;
  type: "izin" | "sakit";
  start_date: string;
  end_date: string;
  reason: string | null;
  attachment_path: string | null;
  status: RequestStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}
