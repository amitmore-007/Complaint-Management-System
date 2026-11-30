from enum import Enum


class AttendanceStatus(str, Enum):
    WORKING = "working"
    ON_BREAK = "on_break"
    CHECKED_OUT = "checked_out"
    ABSENT = "absent"
    PRESENT = "present"  # approved by an admin, no work session yet


class AttendanceRequestStatus(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class AttendanceSessionType(str, Enum):
    WORK = "work"
    BREAK = "break"
