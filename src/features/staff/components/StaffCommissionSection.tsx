import { useRegionalPreferences } from "@/localization/preferences";
import { Text } from "@/components/ui/AppTypography";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

import { DashboardRadius as Radius } from "@/constants/theme";
import { DateRangeField } from "@/components/ui/DateRangeField";
import { staffCommissionsService } from "@/services/staffCommissions.service";
import type { CommissionHistoryEntry } from "@/types/staffCommissions";
import { StaffSectionCard } from "@/features/staff/components/StaffSectionCard";
import { StaffStateView } from "@/features/staff/components/StaffStateView";
import { fetchCommissionHistoryThunk } from "@/middleware/staff/staffCommissions.thunk";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  selectCommissionHistory,
  selectCommissionHistoryError,
  selectCommissionHistoryLoaded,
  selectCommissionHistoryLoading,
} from "@/store/staff/staffCommissions.slice";
import {
  usePearlColors,
  type PearlColors as ThemeColors,
} from "@/components/auth/pearl/usePearlColors";
import { formatAppDate } from "@/utils/dateTime";
import { isValidStaffId } from "@/utils/staffIds";
import { formatCurrency } from "@/utils/currency";

type StaffCommissionSectionProps = {
  staffId?: string | null;
  pearlStyle?: boolean;
};

const toMonthKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const shiftMonth = (month: string, delta: number) => {
  const [year, monthIndex] = month.split("-").map(Number);
  return toMonthKey(new Date(year, monthIndex - 1 + delta, 1));
};

const formatMonthLabel = (month: string) => {
  const [year, monthIndex] = month.split("-").map(Number);
  return formatAppDate(new Date(year, monthIndex - 1, 1));
};

export function StaffCommissionSection({
  staffId,
  pearlStyle = false,
}: StaffCommissionSectionProps) {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors(pearlStyle);
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const dispatch = useAppDispatch();
  const currentMonth = toMonthKey(new Date());
  const [month, setMonth] = useState(currentMonth);
  // A custom date range takes over from the month stepper once one is picked;
  // clearing it hands the section back to whichever month is selected.
  const [range, setRange] = useState<{ startDate: string; endDate: string } | null>(null);
  const [rangeEntries, setRangeEntries] = useState<CommissionHistoryEntry[]>([]);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const rangeRequest = useRef(0);
  const historyArgs = { month, staffId: staffId ?? undefined };

  const history = useAppSelector((state) =>
    selectCommissionHistory(state, historyArgs),
  );
  const historyLoaded = useAppSelector((state) =>
    selectCommissionHistoryLoaded(state, historyArgs),
  );
  const historyLoading = useAppSelector((state) =>
    selectCommissionHistoryLoading(state, historyArgs),
  );
  const historyError = useAppSelector((state) =>
    selectCommissionHistoryError(state, historyArgs),
  );
  const loadRange = useCallback(async (start: string, end: string) => {
    if (!staffId || !isValidStaffId(staffId)) return;
    const request = ++rangeRequest.current;
    setRangeLoading(true);
    setRangeError(null);
    try {
      const rows = await staffCommissionsService.getCommissionHistoryForRange(staffId, start, end);
      if (request === rangeRequest.current) setRangeEntries(rows);
    } catch {
      if (request === rangeRequest.current) {
        setRangeEntries([]);
        setRangeError("Unable to load commission history for this date range.");
      }
    } finally {
      if (request === rangeRequest.current) setRangeLoading(false);
    }
  }, [staffId]);

  // Everything below reads these, so the month and the date range render
  // through exactly the same list, totals and empty/error states.
  const entries = range ? rangeEntries : history;
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  const loading = range ? rangeLoading : historyLoading;
  const loaded = range ? !rangeLoading && !rangeError : historyLoaded;
  const error = range ? rangeError : historyError;
  const periodLabel = range
    ? `${formatAppDate(new Date(range.startDate))} – ${formatAppDate(new Date(range.endDate))}`
    : formatMonthLabel(month);
  const monthTotal = total;

  useEffect(() => {
    if (
      !range &&
      staffId &&
      isValidStaffId(staffId) &&
      !historyLoaded &&
      !historyLoading
    ) {
      void dispatch(fetchCommissionHistoryThunk({ month, staffId }));
    }
  }, [dispatch, staffId, month, range, historyLoaded, historyLoading]);

  return (
    <StaffSectionCard pearlStyle={pearlStyle} title="Commission history">
      <DateRangeField
        startDate={range?.startDate ?? null}
        endDate={range?.endDate ?? null}
        maximumDate={new Date()}
        disabled={loading}
        onChange={(startDate, endDate) => {
          setRange({ startDate, endDate });
          void loadRange(startDate, endDate);
        }}
        onClear={() => { rangeRequest.current += 1; setRange(null); setRangeEntries([]); setRangeError(null); }}
      />
      {/* Hidden while a custom range is applied - the two would disagree. */}
      {range ? null : <View style={styles.monthBar}>
        <TouchableOpacity
          accessibilityLabel="Previous month"
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setMonth(shiftMonth(month, -1))}
          style={styles.monthButton}
        >
          <Ionicons color={Colors.heading} name="chevron-back" size={18} />
        </TouchableOpacity>
        <View style={styles.monthCenter}>
          <Text style={styles.monthLabel}>{formatMonthLabel(month)}</Text>
          {loaded && entries.length > 0 ? (
            <Text style={styles.monthTotal}>
              Total {formatCurrency(monthTotal)}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          accessibilityLabel="Next month"
          accessibilityRole="button"
          accessibilityState={{ disabled: month >= currentMonth }}
          disabled={month >= currentMonth}
          hitSlop={8}
          onPress={() => setMonth(shiftMonth(month, 1))}
          style={[
            styles.monthButton,
            month >= currentMonth && styles.monthButtonDisabled,
          ]}
        >
          <Ionicons color={Colors.heading} name="chevron-forward" size={18} />
        </TouchableOpacity>
      </View>}
      {range && loaded && entries.length > 0 ? (
        <Text style={styles.monthTotal}>Total {formatCurrency(total)}</Text>
      ) : null}
      {error ? (
        <StaffStateView
          actionLabel="Retry"
          description={error}
          onAction={() => {
            if (!staffId) return;
            if (range) return void loadRange(range.startDate, range.endDate);
            void dispatch(fetchCommissionHistoryThunk({ month, staffId }));
          }}
          title="Unable to load commission history"
          variant="error"
        />
      ) : null}
      {!error && loading && !loaded ? (
        <StaffStateView
          description="Fetching commission history."
          loading
          title="Loading history"
        />
      ) : null}
      {!historyError && historyLoaded && history.length === 0 ? (
        <StaffStateView
          description={`No commissions earned in ${periodLabel}.`}
          title="No commission history"
        />
      ) : null}
      {!historyError && history.length > 0 ? (
        <View style={styles.list}>
          {history.map((entry) => (
            <View key={entry.id} style={styles.historyRow}>
              <View>
                <Text style={styles.historyPeriod}>{entry.period ?? "-"}</Text>
                <Text style={styles.historyStatus}>{entry.status}</Text>
              </View>
              <Text style={styles.historyAmount}>
                {formatCurrency(entry.amount)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </StaffSectionCard>
  );
}

const createStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    monthBar: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    monthButton: {
      alignItems: "center",
      backgroundColor: Colors.bg2,
      borderColor: Colors.border,
      borderRadius: Radius.full,
      borderWidth: 1,
      height: 36,
      justifyContent: "center",
      width: 36,
    },
    monthButtonDisabled: {
      opacity: 0.35,
    },
    monthCenter: {
      alignItems: "center",
      flex: 1,
    },
    monthLabel: {
      color: Colors.heading,
      fontSize: 14,
      fontWeight: "800",
    },
    monthTotal: {
      color: Colors.text2,
      fontSize: 12,
      fontWeight: "700",
      marginTop: 2,
    },
    list: {
      gap: 10,
    },
    historyRow: {
      alignItems: "center",
      backgroundColor: Colors.bg2,
      borderColor: Colors.border,
      borderRadius: Radius.md,
      borderWidth: 1,
      flexDirection: "row",
      justifyContent: "space-between",
      padding: 14,
    },
    historyPeriod: {
      color: Colors.heading,
      fontSize: 13,
      fontWeight: "800",
    },
    historyStatus: {
      color: Colors.text2,
      fontSize: 11,
      marginTop: 4,
      textTransform: "capitalize",
    },
    historyAmount: {
      color: Colors.heading,
      fontSize: 14,
      fontWeight: "800",
    },
  });
