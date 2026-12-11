import { useRegionalPreferences } from "@/localization/preferences";
import { maskPhone } from "@/utils/maskPhone";
import { maskClientName } from "@/utils/clientPrivacy";
import { useClientPrivacy } from "@/hooks/useClientPrivacy";
import { Text } from "@/components/ui/AppTypography";
import { ActionButton } from "@/features/appointments/components/shared/ActionButton";
import { BilledItemRow } from "@/features/appointments/components/shared/BilledItemRow";
import { CompleteAppointmentAction } from "@/features/appointments/components/shared/CompleteAppointmentAction";
import { DetailRow, isDetailRowVisible, lastVisibleFlags } from "@/features/appointments/components/shared/DetailRow";
import { HomeServiceCard } from "@/features/appointments/components/shared/HomeServiceCard";
import { ShareLocationCard } from "@/features/appointments/components/shared/ShareLocationCard";
import { StaffLocationCard } from "@/features/appointments/components/shared/StaffLocationCard";
import { isHomeServiceAppointment } from "@/features/appointments/utils/homeService";
import { ScreenShell } from "@/features/appointments/components/shared/ScreenShell";
import { SkeletonList } from "@/features/appointments/components/shared/SkeletonList";
import { StartAppointmentAction } from "@/features/appointments/components/shared/StartAppointmentAction";
import { StateCard } from "@/features/appointments/components/shared/StateCard";
import { useAppointmentStyles } from "@/features/appointments/styles/useAppointmentStyles";
import { formatCurrency } from "@/features/appointments/utils/appointmentForm";
import { formatBusinessDate, formatBusinessTime, getAppointmentGrandTotal, getAppointmentPaymentStatus, getAppointmentSalesSummary, getAppointmentStaffNames, getAppointmentWebStatus, getPartialBillAmounts, toInvoiceSequence } from "@/features/appointments/utils/appointmentScreenHelpers";
import { getJobCardBlocker, getJobCardItems, getJobCardStatus } from "@/features/appointments/utils/jobCard";
import { isAssignedToStaff } from "@/features/appointments/utils/staffAssignment";
import { addRealtimeEntityChangedListener } from "@/services/realtimeEvents";
import { salesService } from "@/services/sales.service";
import { getStaffAppointmentBilling } from "@/utils/staffBilling";
import { fetchAppointmentByIdThunk } from "@/middleware/appointment/appointment.thunk";
import { fetchSaleByIdThunk, fetchSalesInitThunk } from "@/middleware/sales/sales.thunk";
import { selectAppointmentById, selectAppointmentDetailsState } from "@/store/appointment/appointment.slice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectSaleDetail, selectSalesInitData } from "@/store/sales/sales.slice";
import { selectCurrentStaff, selectCurrentStaffError, selectCurrentStaffLoading } from "@/store/staff/staff.slice";
import { formatInvoiceNumber } from "@/utils/receipt";
import { useLocalSearchParams } from "expo-router";
import { RescheduleAppointmentModal } from "@/features/appointments/components/shared/RescheduleAppointmentForm";
import { useEffect, useMemo, useState } from "react";
import { TouchableOpacity, View } from "react-native";
import { AddJobCardItemSheet } from "@/features/appointments/components/shared/AddJobCardItemSheet";
import { buildAddJobCardItemPayload, type JobCardItemDraft } from "@/features/appointments/utils/addJobCardItem";
import { appointmentService } from "@/services/appointment.service";
import { getApiErrorMessage } from "@/services/api";
import { useTaxName } from "@/hooks/useTaxName";

export function AppointmentDetailsScreen({ mode = "owner" }: { mode?: "owner" | "staff" } = {}) {
  "use no memo";
  useRegionalPreferences();
  const { styles } = useAppointmentStyles();
  const dispatch = useAppDispatch();
  const params = useLocalSearchParams<{ id?: string }>();
  const appointmentId = params.id;
  const appointment = useAppSelector((state) => selectAppointmentById(state, appointmentId));
  const detailsState = useAppSelector((state) => selectAppointmentDetailsState(state, appointmentId));
  const saleDetail = useAppSelector(selectSaleDetail);
  const salesInitData = useAppSelector(selectSalesInitData);
  const currentStaff = useAppSelector(selectCurrentStaff);
  const currentStaffError = useAppSelector(selectCurrentStaffError);
  const currentStaffLoading = useAppSelector(selectCurrentStaffLoading);
  const isStaffMode = mode === "staff";
  const [showAddItem, setShowAddItem] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [addItemError, setAddItemError] = useState("");
  const addJobCardItem = async (draft: JobCardItemDraft) => {
    if (!appointment || !appointmentId || addingItem) return;
    setAddingItem(true);
    setAddItemError("");
    try {
      await appointmentService.updateAppointment(
        appointmentId,
        buildAddJobCardItemPayload(appointment, draft),
      );
      setShowAddItem(false);
      // Re-read rather than patch locally: the server recalculates the bill
      // total, and the job card has to show what it actually stored.
      void dispatch(fetchAppointmentByIdThunk(appointmentId));
    } catch (failure) {
      setAddItemError(getApiErrorMessage(failure));
    } finally {
      setAddingItem(false);
    }
  };
  const { showFullName } = useClientPrivacy();
  // A visit stops being trackable the moment it is finished or called off —
  // the ticket's "stop when completed or cancelled", enforced here as well as
  // by the server, so the watcher ends without waiting for a refused ping.
  const isVisitRunning =
    !!appointment &&
    !(["Completed", "Cancelled", "No Show"] as string[]).includes(appointment.status);
  const isStaffAppointment =
    !isStaffMode || !appointment || (currentStaff ? isAssignedToStaff(appointment, currentStaff) : false);

  useEffect(() => {
    if (appointmentId && (!isStaffMode || currentStaff?.id)) {
      void dispatch(fetchAppointmentByIdThunk(appointmentId));
    }
  }, [appointmentId, currentStaff?.id, dispatch, isStaffMode]);

  useEffect(() => {
    // Job card: another staff member starting/finishing a service (or the
    // "it's your turn" notification) must show up on this open screen too.
    if (!isStaffMode || !appointmentId) return;
    return addRealtimeEntityChangedListener(({ entity }) => {
      if (entity === "appointments") void dispatch(fetchAppointmentByIdThunk(appointmentId));
    });
  }, [appointmentId, dispatch, isStaffMode]);

  useEffect(() => {
    // Staff handoff workflow's "pick who to hand this off to" picker reuses
    // Quick Sale's staff roster (already staff-accessible, unlike the full
    // admin Staff list) — fetched once per visit to this screen in staff mode.
    if (isStaffMode) void dispatch(fetchSalesInitThunk());
  }, [dispatch, isStaffMode]);

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const staffRoster = useMemo(() => salesInitData?.staff ?? [], [salesInitData?.staff]);
  const canHandoff = useMemo(
    () => !!currentStaff && (appointment?.billedItems ?? []).some(
      (item) => item.staffId === currentStaff.id && item.status === "completed",
    ),
    [appointment?.billedItems, currentStaff],
  );

  const appointmentInvoiceNumber = formatInvoiceNumber(
    toInvoiceSequence(
      appointment?.raw.invoice_number ??
      appointment?.raw.invoiceNumber ??
      appointment?.raw.invoice_no ??
      appointment?.raw.invoiceNo,
    ),
  );

  // Partial bills (and a few paid ones) never get sale_id on the appointment;
  // find their sale by appointment so the bill can still be printed.
  const [foundSale, setFoundSale] = useState<{ appointmentId: string; saleId: string } | null>(null);
  const lookupClientId = appointment?.clientId;
  const lookupScheduledAt = appointment?.scheduledAt;
  const needsSaleLookup = Boolean(!isStaffMode && appointment && !appointment.saleId && appointment.status !== "Cancelled"
    && getAppointmentPaymentStatus(appointment) !== "Unpaid");
  useEffect(() => {
    if (!needsSaleLookup || !appointmentId) return;
    let cancelled = false;
    salesService.findSaleIdForAppointment({ clientId: lookupClientId, id: appointmentId, scheduledAt: lookupScheduledAt })
      .then((saleId) => { if (!cancelled && saleId) setFoundSale({ appointmentId, saleId }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [appointmentId, lookupClientId, lookupScheduledAt, needsSaleLookup]);
  const billSaleId = appointment?.saleId || (foundSale?.appointmentId === appointment?.id ? foundSale?.saleId : "") || "";

  useEffect(() => {
    // Product/membership/package line items bought alongside (or instead of)
    // a service live on the linked Sale, not on the appointment record — the
    // appointment's own total/service fields stay at 0 for a product-only
    // quick sale, so the sale has to be fetched whenever one is linked, not
    // only when the invoice number happens to be missing.
    if (!isStaffMode && billSaleId) {
      void dispatch(fetchSaleByIdThunk(billSaleId));
    }
  }, [billSaleId, dispatch, isStaffMode]);

  const saleForAppointment = !isStaffMode && saleDetail && billSaleId && saleDetail.id === billSaleId ? saleDetail : null;

  const invoiceNumber =
    appointmentInvoiceNumber ??
    (saleForAppointment ? formatInvoiceNumber(saleForAppointment.receiptNumber) : null);

  const displayName = appointment?.clientName?.trim() ? appointment.clientName.trim() : "Walk-in Client";
  const staffBilling = isStaffMode && appointment ? getStaffAppointmentBilling(appointment, currentStaff) : null;
  // GST-inclusive bill total, worked out as on the web (same source as the calendar preview).
  const billedTotal = staffBilling
    ? staffBilling.total
    : appointment ? getAppointmentGrandTotal(appointment) : saleForAppointment?.total ?? 0;
  // Bill breakdown (subtotal / discount / GST / charges) — same figures as the
  // calendar preview's Sales Summary. Staff mode shows only its own items total.
  const salesSummary = appointment && !isStaffMode ? getAppointmentSalesSummary(appointment) : null;
  const paymentStatus = staffBilling
    ? (staffBilling.paid ? "Paid" : "Unpaid")
    : appointment ? getAppointmentPaymentStatus(appointment) : "Unpaid";
  const displayedPaidAmount = staffBilling ? staffBilling.amountPaid : appointment?.paidAmount ?? 0;
  const partialBill = !staffBilling && appointment && paymentStatus === "Partial"
    ? getPartialBillAmounts(appointment, billedTotal)
    : null;
  // Paid and partially-paid bills can be edited and printed, as on the web.
  const hasBill = !isStaffMode && paymentStatus !== "Unpaid" && appointment?.status !== "Cancelled";
  const visibleBilledItems = staffBilling ? staffBilling.items : appointment?.billedItems ?? [];
  const jobCardItems = isStaffMode && appointment ? getJobCardItems(appointment) : [];
  const jobCardStatus = appointment ? getJobCardStatus(appointment) : "Pending";
  // Booked / No-show / Paid / Partial, labelled as on the web; staff also see a finished job card as Completed.
  const webStatusLabel = appointment ? getAppointmentWebStatus(appointment).label : null;
  const statusLabel = isStaffMode && jobCardStatus === "Completed" ? "Completed" : webStatusLabel;
  const staffNames = appointment ? getAppointmentStaffNames(appointment).join(", ") : "";
  const staffAlert = typeof appointment?.raw.staff_alert === "string" ? appointment.raw.staff_alert.trim() : "";

  // Client Details card: only the actual bottom-most visible row drops its divider.
  const clientNameValue = isStaffMode ? maskClientName(displayName, showFullName) : (appointment ? displayName : null);
  const phoneValue = appointment ? maskPhone(appointment.phone) : null;
  const [clientNameLast, phoneLast] = lastVisibleFlags([clientNameValue, phoneValue]);

  // Appointment Details card.
  const dateValue = appointment ? formatBusinessDate(appointment.scheduledAt) : null;
  const timeValue = appointment
    ? [formatBusinessTime(appointment.startTime || appointment.scheduledAt), formatBusinessTime(appointment.endTime)].filter((value) => value && value !== "-").join(" - ")
    : null;
  const durationValue = appointment ? (appointment.durationLabel || (appointment.durationMinutes ? `${appointment.durationMinutes} mins` : null)) : null;
  const staffValue = staffNames || (isStaffMode ? currentStaff?.name : appointment?.staffName);
  const [dateLast, timeLast, durationLast, staffLast, statusLast] = lastVisibleFlags([dateValue, timeValue, durationValue, staffValue, statusLabel]);

  // Payment & Billing card.
  const paymentStatusValue = paymentStatus === "Paid" ? "Paid successfully" : isStaffMode ? appointment?.paymentStatus : paymentStatus === "Partial" ? "Partially paid" : "Unpaid";
  const taxName = useTaxName();
  const paymentMethodValue = appointment?.paymentMethod;
  const subtotalValue = salesSummary ? formatCurrency(salesSummary.subtotal) : null;
  const discountValue = salesSummary && salesSummary.discount > 0 ? `-${formatCurrency(salesSummary.discount)}` : null;
  const couponRowLabel = salesSummary?.couponCode ? `Coupon (${salesSummary.couponCode})` : "Coupon";
  const couponValue = salesSummary && salesSummary.couponDiscount > 0 ? `-${formatCurrency(salesSummary.couponDiscount)}` : null;
  const taxRowLabel = salesSummary?.taxLabel || taxName;
  const taxValue = salesSummary && salesSummary.totalTax > 0 ? `+${formatCurrency(salesSummary.totalTax)}` : null;
  const exChargesValue = salesSummary && salesSummary.exCharges > 0 ? `+${formatCurrency(salesSummary.exCharges)}` : null;
  const tipValue = salesSummary && salesSummary.tipAmount > 0 ? formatCurrency(salesSummary.tipAmount) : null;
  const totalAmountValue = formatCurrency(isStaffMode ? billedTotal : (partialBill?.total ?? (billedTotal || (appointment?.amount ?? 0))));
  const amountPaidValue = displayedPaidAmount === null ? "Not allocated by staff" : isStaffMode || displayedPaidAmount > 0 ? formatCurrency(displayedPaidAmount) : null;
  const dueAmountValue = partialBill ? formatCurrency(partialBill.due) : null;
  const [
    paymentStatusLast, paymentMethodLast, subtotalLast, discountLast, couponLast, taxLast, exChargesLast, tipLast, totalAmountLast, amountPaidLast, dueAmountLast,
  ] = lastVisibleFlags([paymentStatusValue, paymentMethodValue, subtotalValue, discountValue, couponValue, taxValue, exChargesValue, tipValue, totalAmountValue, amountPaidValue, dueAmountValue]);

  // Services & Products card: the items list's own divider drops only when no
  // Duration row follows it (when Duration does render, dividers stay to
  // separate items from it).
  const servicesDurationVisible = isDetailRowVisible(durationValue);

  return (
    <ScreenShell
      onRefresh={() => {
        if (appointmentId) {
          void dispatch(fetchAppointmentByIdThunk(appointmentId));
        }
      }}
      refreshing={detailsState?.loading}
      showCreateAction={!isStaffMode}
      title={isStaffMode ? "My Appointment" : "Appointment Details"}
    >
      {(detailsState?.loading || (isStaffMode && currentStaffLoading)) && !appointment ? <SkeletonList /> : null}
      {isStaffMode && currentStaffError && !appointment ? (
        <StateCard
          actionLabel="Retry"
          icon="cloud-offline-outline"
          message={currentStaffError}
          onAction={() => appointmentId && void dispatch(fetchAppointmentByIdThunk(appointmentId))}
          title="Unable to resolve staff profile"
          tone="error"
        />
      ) : null}
      {detailsState?.error && !appointment ? (
        <StateCard
          actionLabel="Retry"
          icon="cloud-offline-outline"
          message={detailsState.error}
          onAction={() => appointmentId && void dispatch(fetchAppointmentByIdThunk(appointmentId))}
          title="Unable to load appointment"
          tone="error"
        />
      ) : null}
      {!detailsState?.loading && !appointment ? (
        <StateCard
          icon="calendar-clear-outline"
          message="This appointment could not be found in the API response."
          title="Appointment not found"
        />
      ) : null}
      {appointment && !isStaffAppointment ? (
        <StateCard
          icon="lock-closed-outline"
          message="This appointment is not assigned to your staff profile."
          title="Appointment unavailable"
          tone="error"
        />
      ) : null}
      {appointment && isStaffAppointment ? (
        <>
          {!isStaffMode ? (
            <View style={styles.detailInvoiceRow}>
              <View style={styles.detailHeroCopy}>
                <Text translate style={styles.detailInvoiceLabel}>Invoice Number</Text>
                <Text style={styles.detailInvoiceNumber}>{invoiceNumber ?? "Not billed yet"}</Text>
              </View>
              <View style={[styles.previewStatusBadge, paymentStatus === "Paid" ? styles.previewPaidBadge : paymentStatus === "Partial" ? styles.previewPartialBadge : styles.previewUnpaidBadge]}>
                <Text style={[styles.previewStatusText, paymentStatus === "Partial" ? styles.previewPartialText : paymentStatus === "Unpaid" && styles.previewUnpaidText]}>{paymentStatus}</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.formCard}>
            <Text translate style={styles.sectionTitle}>Client Details</Text>
            {isStaffMode ? <DetailRow label="Client Code" value={appointment.clientCode ?? "Not available"} /> : null}
            <DetailRow label="Client Name" value={clientNameValue} last={clientNameLast} />
            <DetailRow label="Phone" value={phoneValue} last={phoneLast} />
          </View>

          <View style={styles.formCard}>
            <Text translate style={styles.sectionTitle}>Appointment Details</Text>
            <DetailRow label="Date" value={dateValue} last={dateLast} />
            <DetailRow label="Time" value={timeValue} last={timeLast} />
            <DetailRow label="Duration" value={durationValue} last={durationLast} />
            <DetailRow label="Staff" value={staffValue} last={staffLast} />
            <DetailRow label="Status" value={statusLabel} last={statusLast} />
          </View>

          {/* Above the job card: a Home Service address is needed to reach the
              client, so it has to be readable before the service is started. */}
          <HomeServiceCard appointment={appointment} />

          {/* Live location, Home Service only. The staff member it is assigned
              to gets the share control; everyone else with the booking open
              gets the viewer, which renders nothing until a position exists
              (and nothing at all without view_home_service_tracking). */}
          {appointmentId && isHomeServiceAppointment(appointment) ? (
            isStaffMode ? (
              isStaffAppointment ? (
                <ShareLocationCard appointmentId={appointmentId} trackable={isVisitRunning} />
              ) : null
            ) : (
              <StaffLocationCard appointmentId={appointmentId} enabled />
            )
          ) : null}

          {staffAlert ? (
            <View style={styles.formCard}>
              <Text translate style={styles.sectionTitle}>Staff Alert</Text>
              <Text style={styles.notesText}>{staffAlert}</Text>
            </View>
          ) : null}

          {isStaffMode && jobCardItems.length > 0 ? (
            <View style={styles.formCard}>
              <Text translate style={styles.sectionTitle}>Job Card</Text>
              <DetailRow label="Job Status" value={jobCardStatus} />
              {jobCardItems.map((item, index) => (
                <BilledItemRow
                  appointmentId={appointment.id}
                  blocker={getJobCardBlocker(jobCardItems, index)}
                  canHandoff={canHandoff}
                  currentStaffId={currentStaff?.id}
                  hidePrice
                  isStaffMode
                  item={item}
                  key={item.id ?? `${item.type}-${item.name}-${index}`}
                  staffRoster={staffRoster}
                />
              ))}
              {/* Mid-service add: the client asks for something extra while the
                  staff member is working, so they add it here themselves. */}
              {currentStaff?.id ? (
                <>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={addingItem}
                    onPress={() => setShowAddItem(true)}
                    style={styles.addJobCardItemButton}
                  >
                    <Text translate style={styles.addJobCardItemLabel}>
                      {addingItem ? "Adding…" : "+ Add service or product"}
                    </Text>
                  </TouchableOpacity>
                  {addItemError ? (
                    <Text accessibilityRole="alert" style={styles.jobCardErrorText}>{addItemError}</Text>
                  ) : null}
                </>
              ) : null}
            </View>
          ) : null}

          <View style={styles.formCard}>
            <Text translate style={styles.sectionTitle}>Payment & Billing</Text>
            <DetailRow label="Payment Status" value={paymentStatusValue} last={paymentStatusLast} />
            <DetailRow label="Payment Method" value={paymentMethodValue} last={paymentMethodLast} />
            {salesSummary ? (
              <>
                <DetailRow label="Subtotal" value={subtotalValue} last={subtotalLast} />
                <DetailRow label="Discount" value={discountValue} last={discountLast} />
                <DetailRow label={couponRowLabel} value={couponValue} last={couponLast} />
                <DetailRow label={taxRowLabel} value={taxValue} last={taxLast} />
                <DetailRow label="Extra Charges" value={exChargesValue} last={exChargesLast} />
                <DetailRow label="Staff Tip" value={tipValue} last={tipLast} />
              </>
            ) : null}
            <DetailRow label={isStaffMode ? "Your Items Total" : "Total Amount"} value={totalAmountValue} last={totalAmountLast} />
            <DetailRow label="Amount Paid" value={amountPaidValue} last={amountPaidLast} />
            <DetailRow label="Due Amount" value={dueAmountValue} last={dueAmountLast} />
          </View>

          <View style={styles.formCard}>
            <Text translate style={styles.sectionTitle}>{isStaffMode ? "Your Services & Products" : "Services & Products"}</Text>
            {visibleBilledItems.length > 0 && isStaffMode ? (
              // Start/Finish/Hand Off live on the Job Card above; this is the bill view.
              visibleBilledItems.map((item, index) => (
                <DetailRow
                  key={item.id ?? `${item.type}-${item.name}-${index}`}
                  label={`${item.name}${item.quantity > 1 ? ` × ${item.quantity}` : ""}`}
                  value={formatCurrency(item.totalAmount ?? item.price)}
                  last={!servicesDurationVisible && index === visibleBilledItems.length - 1}
                />
              ))
            ) : visibleBilledItems.length > 0 ? (
              visibleBilledItems.map((item, index) => (
                <BilledItemRow
                  appointmentId={appointment?.id ?? ""}
                  canHandoff={canHandoff}
                  currentStaffId={currentStaff?.id}
                  isStaffMode={isStaffMode}
                  item={item}
                  key={item.id ?? `${item.type}-${item.name}-${index}`}
                  last={!servicesDurationVisible && index === visibleBilledItems.length - 1}
                  staffRoster={staffRoster}
                />
              ))
            ) : saleForAppointment && saleForAppointment.lineItems.length > 0 ? (
              saleForAppointment.lineItems.map((item, index) => (
                <DetailRow
                  key={item.id}
                  label={`${item.name}${item.quantity > 1 ? ` × ${item.quantity}` : ""}`}
                  value={formatCurrency(item.totalPrice)}
                  last={!servicesDurationVisible && index === saleForAppointment.lineItems.length - 1}
                />
              ))
            ) : isStaffMode ? (
              <Text translate style={styles.notesText}>No items assigned to you.</Text>
            ) : (
              <DetailRow label={appointment?.serviceName || "Service"} value={formatCurrency(billedTotal || (appointment?.amount ?? 0))} last={!servicesDurationVisible} />
            )}
            <DetailRow label="Duration" value={durationValue} last />
          </View>

          {!isStaffMode && appointment.notes && appointment.notes.trim() ? (
            <View style={styles.formCard}>
              <Text translate style={styles.sectionTitle}>Notes</Text>
              <Text style={styles.notesText}>{appointment.notes}</Text>
            </View>
          ) : null}

          <View style={styles.actionGrid}>
            {!isStaffMode && appointment.status === "Confirmed" ? <StartAppointmentAction appointment={appointment} /> : null}
            {!isStaffMode && appointment.status === "In Progress" ? <CompleteAppointmentAction appointment={appointment} /> : null}
            {hasBill ? (
              <>
                <ActionButton icon="create-outline" label="Edit" route={`/appointments/${appointment.id}/edit`} />
                {billSaleId ? (
                  <ActionButton icon="print-outline" label="Print Bill" route={`/quick-sale/checkout?saleId=${encodeURIComponent(billSaleId)}&openReceipt=1`} />
                ) : null}
              </>
            ) : null}
            {!isStaffMode ? (
              <>
                <ActionButton icon="calendar-outline" label="Reschedule" onPress={() => setRescheduleOpen(true)} />
                <ActionButton icon="close-circle-outline" label="Cancel" route={`/appointments/${appointment.id}/cancel`} danger />
              </>
            ) : null}
          </View>
          {!isStaffMode ? (
            <RescheduleAppointmentModal appointment={appointment} onClose={() => setRescheduleOpen(false)} visible={rescheduleOpen} />
          ) : null}
          {isStaffMode && currentStaff?.id ? (
            <AddJobCardItemSheet
              onAdd={(draft) => void addJobCardItem(draft)}
              onClose={() => setShowAddItem(false)}
              saving={addingItem}
              services={salesInitData?.services ?? []}
              staffId={currentStaff.id}
              staffOptions={staffRoster.map((member) => ({ id: member.id, name: member.name }))}
              staffName={currentStaff.name}
              visible={showAddItem}
            />
          ) : null}
        </>
      ) : null}
    </ScreenShell>
  );
}
