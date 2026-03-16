import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  ActivityIndicator,
  FlatList,
  Alert,
  Platform,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Icon from "react-native-vector-icons/Ionicons";
import DateTimePicker from "@react-native-community/datetimepicker";

const API_BASE = "https://angwfm.vishvin.com/wfms-service/feexecutive";

const FLAG_FIELD_MAP = {
  1: "TotalCandidatesCount",
  2: "TotalMarketingCounts",
  3: "TotalMobilisationCounts",
  4: "GrandTotal",
};

const ExecutiveTimelineScreen = ({ navigation, route }) => {
  const { userId, token, userEmail } = route.params || {};

  const [statsLoading, setStatsLoading] = useState(true);
  const [stats, setStats] = useState({
    total: "-", marketing: "-", mobilisation: "-", addCandidate: "-",
  });

  const [activitiesLoading, setActivitiesLoading]   = useState(true);
  const [allActivities, setAllActivities]           = useState([]);
  const [filteredActivities, setFilteredActivities] = useState([]);

  const [activeFilter, setActiveFilter] = useState("All");

  // ── Date filter — null means "not set" (same as UploadedListScreen) ─────────
  const [fromDate, setFromDate] = useState(null);
  const [toDate,   setToDate]   = useState(null);

  // Single picker state — "from" | "to" | null
  const [showDatePicker, setShowDatePicker]     = useState(false);
  const [datePickerType, setDatePickerType]     = useState("from");

  const [searchQuery, setSearchQuery]           = useState("");
  const [selectedActivity, setSelectedActivity] = useState(null);

  // ── API ───────────────────────────────────────────────────────────────────

  const fetchCount = async (flagId) => {
    try {
      const res = await fetch(API_BASE, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : "",
          Accept: "application/json",
        },
        body: JSON.stringify({ flagId, UserId: userId }),
      });
      const result = await res.json();
      if (result.status && result.data?.length > 0)
        return String(result.data[0][FLAG_FIELD_MAP[flagId]] ?? "0");
      return "0";
    } catch { return "-"; }
  };

  const fetchStats = async () => {
    setStatsLoading(true);
    try {
      const [addCandidate, marketing, mobilisation, total] = await Promise.all([
        fetchCount(1), fetchCount(2), fetchCount(3), fetchCount(4),
      ]);
      setStats({ addCandidate, marketing, mobilisation, total });
    } finally { setStatsLoading(false); }
  };

  const fetchActivities = async () => {
    setActivitiesLoading(true);
    try {
      const res = await fetch(API_BASE, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : "",
          Accept: "application/json",
        },
        body: JSON.stringify({ flagId: 5, UserId: userId }),
      });
      const result = await res.json();
      setAllActivities(result.status && Array.isArray(result.data) ? result.data : []);
    } catch (e) {
      Alert.alert("Error", "Failed to load activities.");
      setAllActivities([]);
    } finally { setActivitiesLoading(false); }
  };

  useEffect(() => {
    fetchStats();
    fetchActivities();
  }, []);

  // ── Filter — exact same logic as UploadedListScreen ───────────────────────

  useEffect(() => {
    let result = allActivities;

    // 1. Type filter
    if (activeFilter !== "All") {
      result = result.filter((item) => (item.Type || "").trim() === activeFilter.trim());
    }

    // 2. Date filter — only applied when user has actually picked a date
    if (fromDate || toDate) {
      result = result.filter((item) => {
        const itemDate = new Date(item.CreatedAt);

        if (fromDate) {
          const from = new Date(fromDate);
          from.setHours(0, 0, 0, 0);
          const itemCopy = new Date(itemDate);
          itemCopy.setHours(0, 0, 0, 0);
          if (itemCopy < from) return false;
        }

        if (toDate) {
          const to = new Date(toDate);
          to.setHours(23, 59, 59, 999);
          const itemCopy = new Date(itemDate);
          itemCopy.setHours(23, 59, 59, 999);
          if (itemCopy > to) return false;
        }

        return true;
      });
    }

    // 3. Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter((item) => (item.Title || "").toLowerCase().includes(q));
    }

    setFilteredActivities(result);
  }, [allActivities, activeFilter, fromDate, toDate, searchQuery]);

  // ── Date picker — same pattern as UploadedListScreen ─────────────────────

  const openDatePicker = (type) => {
    setDatePickerType(type);
    setShowDatePicker(true);
  };

  const handleDateChange = (event, selectedDate) => {
    setShowDatePicker(false);
    if (selectedDate) {
      if (datePickerType === "from") {
        setFromDate(selectedDate);
      } else {
        setToDate(selectedDate);
      }
    }
  };

  const clearDateFilters = () => {
    setFromDate(null);
    setToDate(null);
  };

  const formatDateDisplay = (date) => {
    if (!date) return "DD-MM-YYYY";
    const day   = date.getDate().toString().padStart(2, "0");
    const month = (date.getMonth() + 1).toString().padStart(2, "0");
    const year  = date.getFullYear();
    return `${day}-${month}-${year}`;
  };

  // ── Display helpers ───────────────────────────────────────────────────────

  const formatDate = (iso) => {
    if (!iso) return "-";
    const d = new Date(iso);
    if (isNaN(d)) return "-";
    return `${String(d.getDate()).padStart(2,"0")}-${String(d.getMonth()+1).padStart(2,"0")}-${d.getFullYear()}`;
  };

  const formatTime = (iso) => {
    if (!iso) return "-";
    const d = new Date(iso);
    return isNaN(d) ? "-" : d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  };

  const formatDateTime = (iso) => {
    if (!iso) return "-";
    return `${formatDate(iso)}, ${formatTime(iso)}`;
  };

  const getTypeConfig = (type) => {
    switch ((type || "").trim()) {
      case "Marketing":    return { color: "#3B6FD8", bgColor: "#E8F0FE" };
      case "Mobilisation": return { color: "#8B5CF6", bgColor: "#F3E8FF" };
      case "Candidate":    return { color: "#10B981", bgColor: "#E0F2E9" };
      default:             return { color: "#6B7280", bgColor: "#F3F4F6" };
    }
  };

  const getTitleColumnLabel = () => {
    switch (activeFilter) {
      case "Marketing":
      case "Mobilisation": return "Description";
      case "Candidate":    return "Name";
      default:             return "Description / Name";
    }
  };

  // ── Render helpers ────────────────────────────────────────────────────────

  const renderTableHeader = () => (
    <View style={styles.tableHeader}>
      <Text style={[styles.headerCell, styles.colNo]}>#</Text>
      <Text style={[styles.headerCell, styles.colDate]}>Date</Text>
      <Text style={[styles.headerCell, styles.colTime]}>Time</Text>
      <Text style={[styles.headerCell, styles.colType]}>Type</Text>
      <Text style={[styles.headerCell, styles.colTitle]}>{getTitleColumnLabel()}</Text>
    </View>
  );

  const renderRow = ({ item, index }) => {
    const cfg = getTypeConfig(item.Type);
    return (
      <TouchableOpacity
        style={[styles.tableRow, index % 2 === 0 ? styles.rowEven : styles.rowOdd]}
        onPress={() => setSelectedActivity(item)}
        activeOpacity={0.7}
      >
        <Text style={[styles.cell, styles.colNo, { color: "#9CA3AF" }]}>{index + 1}</Text>
        <Text style={[styles.cell, styles.colDate]}>{formatDate(item.CreatedAt)}</Text>
        <Text style={[styles.cell, styles.colTime]}>{formatTime(item.CreatedAt)}</Text>
        <View style={[styles.cell, styles.colType]}>
          <View style={[styles.typeBadge, { backgroundColor: cfg.bgColor }]}>
            <Text style={[styles.typeText, { color: cfg.color }]}>{item.Type}</Text>
          </View>
        </View>
        <Text style={[styles.cell, styles.colTitle]} numberOfLines={2}>{item.Title || "-"}</Text>
      </TouchableOpacity>
    );
  };

  const StatCard = ({ value, label, color, onPress, active }) => (
    <TouchableOpacity
      style={[styles.statCard, active && { borderBottomWidth: 2, borderBottomColor: color || "#1F2937" }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      {statsLoading ? (
        <ActivityIndicator size="small" color={color || "#1F2937"} />
      ) : (
        <Text style={[styles.statNumber, { color: color || "#1F2937" }]}>{value}</Text>
      )}
      <Text style={[styles.statLabel, active && { color: color || "#1F2937", fontWeight: "700" }]}>{label}</Text>
    </TouchableOpacity>
  );

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F5F8FC" translucent={false} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icon name="arrow-back" size={24} color="#1F2937" />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Activity Log</Text>
          {userEmail ? <Text style={styles.headerSubtitle}>{userEmail}</Text> : null}
        </View>
        <TouchableOpacity
          onPress={() => { fetchStats(); fetchActivities(); }}
          style={styles.refreshBtn}
        >
          <Icon name="refresh" size={24} color="#3B6FD8" />
        </TouchableOpacity>
      </View>

      {/* Stats */}
      <View style={styles.statsContainer}>
        <StatCard value={stats.total}        label="Total"        color="#1F2937" active={activeFilter === "All"}          onPress={() => setActiveFilter("All")} />
        <StatCard value={stats.marketing}    label="Marketing"    color="#3B6FD8" active={activeFilter === "Marketing"}    onPress={() => setActiveFilter("Marketing")} />
        <StatCard value={stats.mobilisation} label="Mobilisation" color="#8B5CF6" active={activeFilter === "Mobilisation"} onPress={() => setActiveFilter("Mobilisation")} />
        <StatCard value={stats.addCandidate} label="Candidate"    color="#10B981" active={activeFilter === "Candidate"}   onPress={() => setActiveFilter("Candidate")} />
      </View>

      {/* Date Range Filter — same layout as UploadedListScreen */}
      <View style={styles.dateRow}>
        {/* FROM */}
        <TouchableOpacity style={styles.dateBox} onPress={() => openDatePicker("from")}>
          <Icon name="calendar-outline" size={14} color="#6B7280" />
          <Text style={styles.dateLabel}>  From: </Text>
          <Text style={[styles.dateValue, fromDate && { color: "#1F2937" }]}>
            {formatDateDisplay(fromDate)}
          </Text>
        </TouchableOpacity>

        {/* TO */}
        <TouchableOpacity style={styles.dateBox} onPress={() => openDatePicker("to")}>
          <Icon name="calendar-outline" size={14} color="#6B7280" />
          <Text style={styles.dateLabel}>  To: </Text>
          <Text style={[styles.dateValue, toDate && { color: "#1F2937" }]}>
            {formatDateDisplay(toDate)}
          </Text>
        </TouchableOpacity>

        <View style={styles.resultCount}>
          <Text style={styles.resultCountText}>{filteredActivities.length} records</Text>
        </View>
      </View>

      {/* Clear button — shown only when a date is set */}
      {(fromDate || toDate) && (
        <TouchableOpacity style={styles.clearDateButton} onPress={clearDateFilters}>
          <Icon name="close-circle-outline" size={15} color="#EF4444" />
          <Text style={styles.clearDateText}>  Clear Date Filters</Text>
        </TouchableOpacity>
      )}

      {/* Date Picker — same as UploadedListScreen */}
      {showDatePicker && (
        <DateTimePicker
          value={datePickerType === "from" ? (fromDate || new Date()) : (toDate || new Date())}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={handleDateChange}
          maximumDate={new Date()}
        />
      )}

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Icon name="search-outline" size={16} color="#9CA3AF" style={{ marginRight: 8 }} />
        <TextInput
          style={styles.searchInput}
          placeholder={
            activeFilter === "Candidate" ? "Search by name..." :
            activeFilter === "All"       ? "Search by description / name..." :
                                           "Search by description..."
          }
          placeholderTextColor="#9CA3AF"
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery("")}>
            <Icon name="close-circle" size={16} color="#9CA3AF" />
          </TouchableOpacity>
        )}
      </View>

      {/* Table */}
      {activitiesLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3B6FD8" />
          <Text style={styles.loadingText}>Loading activities...</Text>
        </View>
      ) : (
        <View style={styles.tableContainer}>
          {renderTableHeader()}
          <FlatList
            data={filteredActivities}
            renderItem={renderRow}
            keyExtractor={(item, i) => `${item.Id}-${i}`}
            contentContainerStyle={styles.tableBody}
            showsVerticalScrollIndicator={true}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Icon name="document-text-outline" size={50} color="#D1D5DB" />
                <Text style={styles.emptyTitle}>No Activities Found</Text>
                <Text style={styles.emptyText}>No records match the selected filters.</Text>
              </View>
            }
          />
        </View>
      )}

      {/* Detail Modal */}
      {selectedActivity && (
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Activity Details</Text>
              <TouchableOpacity onPress={() => setSelectedActivity(null)}>
                <Icon name="close" size={24} color="#1F2937" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody}>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Type</Text>
                <View style={[styles.typeBadge, { backgroundColor: getTypeConfig(selectedActivity.Type).bgColor }]}>
                  <Text style={[styles.typeText, { color: getTypeConfig(selectedActivity.Type).color }]}>
                    {selectedActivity.Type}
                  </Text>
                </View>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Title</Text>
                <Text style={styles.detailValue}>{selectedActivity.Title || "-"}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Date & Time</Text>
                <Text style={styles.detailValue}>{formatDateTime(selectedActivity.CreatedAt)}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>ID</Text>
                <Text style={styles.detailValue}>#{selectedActivity.Id}</Text>
              </View>
            </ScrollView>
            <TouchableOpacity style={styles.closeButton} onPress={() => setSelectedActivity(null)}>
              <Text style={styles.closeButtonText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
};

export default ExecutiveTimelineScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F8FC" },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    padding: 16, backgroundColor: "#fff", borderBottomWidth: 1, borderColor: "#E5E7EB",
  },
  backBtn:    { padding: 4 },
  refreshBtn: { padding: 4 },
  headerTitle:    { fontSize: 18, fontWeight: "700", color: "#1F2937" },
  headerSubtitle: { fontSize: 13, color: "#6B7280", marginTop: 2 },

  statsContainer: {
    flexDirection: "row", backgroundColor: "#fff",
    borderBottomWidth: 1, borderColor: "#E5E7EB",
  },
  statCard: {
    flex: 1, alignItems: "center", paddingVertical: 12,
    paddingHorizontal: 4, minHeight: 56, justifyContent: "center",
  },
  statNumber: { fontSize: 20, fontWeight: "700" },
  statLabel:  { fontSize: 10, color: "#6B7280", marginTop: 2, textAlign: "center" },

  // Date row
  dateRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#fff",
    paddingHorizontal: 12, paddingVertical: 10,
    borderBottomWidth: 1, borderColor: "#E5E7EB", gap: 8,
  },
  dateBox: {
    flex: 1, flexDirection: "row", alignItems: "center",
    backgroundColor: "#F3F4F6", borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 8,
  },
  dateLabel: { fontSize: 11, color: "#6B7280" },
  dateValue: { fontSize: 11, fontWeight: "700", color: "#9CA3AF" },
  resultCount: {
    backgroundColor: "#EEF2FF", borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 8,
  },
  resultCountText: { fontSize: 11, fontWeight: "700", color: "#3B6FD8" },

  clearDateButton: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#fff",
    paddingHorizontal: 16, paddingVertical: 6,
    borderBottomWidth: 1, borderColor: "#F3F4F6",
  },
  clearDateText: { color: "#EF4444", fontSize: 12, fontWeight: "600" },

  searchContainer: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#fff",
    marginHorizontal: 12, marginVertical: 8, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 9,
    borderWidth: 1, borderColor: "#E5E7EB", elevation: 1,
  },
  searchInput: { flex: 1, fontSize: 13, color: "#1F2937", padding: 0 },

  tableContainer: { flex: 1, backgroundColor: "#fff" },
  tableHeader: {
    flexDirection: "row", backgroundColor: "#F9FAFB",
    paddingVertical: 10, paddingHorizontal: 8,
    borderBottomWidth: 2, borderColor: "#E5E7EB",
  },
  headerCell: { fontSize: 11, fontWeight: "700", color: "#374151" },
  tableRow: {
    flexDirection: "row", paddingVertical: 11, paddingHorizontal: 8,
    borderBottomWidth: 1, borderColor: "#F3F4F6",
  },
  rowEven: { backgroundColor: "#fff" },
  rowOdd:  { backgroundColor: "#FAFAFA" },
  cell:    { fontSize: 12, color: "#1F2937" },
  colNo:    { width: "7%" },
  colDate:  { width: "22%" },
  colTime:  { width: "18%" },
  colType:  { width: "25%" },
  colTitle: { width: "28%" },
  typeBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 4, alignSelf: "flex-start" },
  typeText:  { fontSize: 10, fontWeight: "600" },
  tableBody: { flexGrow: 1 },

  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  loadingText: { marginTop: 12, fontSize: 14, color: "#6B7280" },
  emptyContainer: { alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  emptyTitle: { fontSize: 16, fontWeight: "600", color: "#374151", marginTop: 12 },
  emptyText:  { fontSize: 13, color: "#9CA3AF", marginTop: 4, textAlign: "center", paddingHorizontal: 40 },

  modalOverlay: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center",
    alignItems: "center", zIndex: 1000,
  },
  modalContent: {
    backgroundColor: "#fff", borderRadius: 12,
    width: "88%", maxHeight: "70%", overflow: "hidden",
  },
  modalHeader: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    padding: 16, borderBottomWidth: 1, borderColor: "#E5E7EB",
  },
  modalTitle: { fontSize: 17, fontWeight: "700", color: "#1F2937" },
  modalBody:  { padding: 16 },
  detailRow:  { marginBottom: 16 },
  detailLabel: {
    fontSize: 12, fontWeight: "600", color: "#6B7280", marginBottom: 6,
    textTransform: "uppercase", letterSpacing: 0.5,
  },
  detailValue: { fontSize: 15, color: "#1F2937", lineHeight: 22 },
  closeButton: {
    margin: 16, backgroundColor: "#3B6FD8",
    padding: 12, borderRadius: 8, alignItems: "center",
  },
  closeButtonText: { color: "#fff", fontSize: 15, fontWeight: "600" },
});