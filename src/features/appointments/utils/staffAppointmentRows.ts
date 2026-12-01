import type { AppointmentListItem } from "@/types/appointment";

import { getJobCardStatus } from "./jobCard";

/** Done for the staff side: paid/completed, or every job card service finished. */
export const isStaffAppointmentCompleted = (appointment: AppointmentListItem) =>
  appointment.status === "Completed" || getJobCardStatus(appointment) === "Completed";
