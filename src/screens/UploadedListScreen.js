import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  StatusBar,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Icon from "react-native-vector-icons/Ionicons";
import DateTimePicker from "@react-native-community/datetimepicker";

const UploadedListScreen = ({ navigation, route }) => {
  // 1. Extract Token and UserId from Navigation Params
  const { token, userId } = route.params || { token: null, userId: null };

  // 2. State Management
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  
  const [searchText, setSearchText] = useState("");
  const [searchBy, setSearchBy] = useState("Name"); 
  const [showDropdown, setShowDropdown] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  
  // Date Picker States
  const [fromDate, setFromDate] = useState(null);
  const [toDate, setToDate] = useState(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [datePickerType, setDatePickerType] = useState("from");

  const itemsPerPage = 8;
  
  const searchOptions = ["Name", "Location", "Skill", "Mobile", "Aadhar"];

  // 3. API URL
  const API_URL = 'https://angwfm.vishvin.com/wfms-service/candidateList';

  // 4. Fetch Data on Mount
  useEffect(() => {
    fetchCandidates();
  }, []);

  const fetchCandidates = async () => {
    if (!userId) {
      Alert.alert("Error", "User ID not found");
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      // POST request with body
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        body: JSON.stringify({
          flagId: 1,
          userId: userId
        }),
      });

      const result = await response.json();
      console.log("API Response:", result);

      if (response.ok && result.status === true) {
        // Map the data according to the actual API response structure
        const mappedData = result.data.map(item => ({
          id: item.CandiDatesId?.toString() || Math.random().toString(),
          name: item.FullName || "-",
          aadhar: item.AadharNumber || "-", 
          mobile: item.MobileNumber || "-",
          
          // Location fields
          state: item.StateName || "-",
          district: item.DistrictName || "-",
          
          // Combined field for Search Logic
          location: `${item.DistrictName || ""} ${item.StateName || ""}`.trim() || "-",

          // Skills/Department fields
          skill: item.DepartmentName || "-",
          specialSkill: item.DesignationName || "-",
          siteName: item.MainSitesName || "-",

          // Creation date
          date: formatISODate(item.CreatedAt), 
          rawDate: item.CreatedAt ? new Date(item.CreatedAt) : new Date(),
          
          // Tentative Joining Date
          joiningDate: item.TentJoinDate ? formatISODate(item.TentJoinDate) : "-",
          rawJoiningDate: item.TentJoinDate ? new Date(item.TentJoinDate) : null
        }));

        setCandidates(mappedData);
      } else {
        console.log("API Error:", result.message);
        Alert.alert("Error", result.message || "Failed to fetch candidates list");
        setCandidates([]);
      }
    } catch (error) {
      console.error("Network Error:", error);
      Alert.alert("Error", "Network error. Please check your connection.");
      setCandidates([]);
    } finally {
      setLoading(false);
    }
  };

  // Format ISO Date to DD-MM-YYYY
  const formatISODate = (isoString) => {
    if (!isoString) return "-";
    
    const date = new Date(isoString);
    
    // Check if the date is invalid
    if (isNaN(date.getTime())) return "-";

    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    
    return `${day}-${month}-${year}`;
  };

  // Filtering Logic
  const filteredData = candidates.filter((item) => {
    let matchesSearch = true;
    if (searchText) {
      const searchLower = searchText.toLowerCase();
      
      switch(searchBy) {
        case "Name":
          matchesSearch = item.name.toLowerCase().includes(searchLower);
          break;
        case "Location":
          matchesSearch = item.location.toLowerCase().includes(searchLower) ||
                         item.state.toLowerCase().includes(searchLower) ||
                         item.district.toLowerCase().includes(searchLower);
          break;
        case "Skill":
          matchesSearch = item.skill.toLowerCase().includes(searchLower) ||
                         item.specialSkill.toLowerCase().includes(searchLower);
          break;
        case "Mobile":
          matchesSearch = item.mobile.toLowerCase().includes(searchLower);
          break;
        case "Aadhar":
          matchesSearch = item.aadhar.toLowerCase().includes(searchLower);
          break;
        default:
          matchesSearch = true;
      }
    }

    let matchesDate = true;
    if (fromDate || toDate) {
      const itemDate = item.rawDate;
      
      if (fromDate) {
        const from = new Date(fromDate);
        from.setHours(0, 0, 0, 0);
        const itemDateCopy = new Date(itemDate);
        itemDateCopy.setHours(0, 0, 0, 0);
        if (itemDateCopy < from) matchesDate = false;
      }
      
      if (toDate && matchesDate) {
        const to = new Date(toDate);
        to.setHours(23, 59, 59, 999);
        const itemDateCopy = new Date(itemDate);
        itemDateCopy.setHours(23, 59, 59, 999);
        if (itemDateCopy > to) matchesDate = false;
      }
    }

    return matchesSearch && matchesDate;
  });

  // Pagination Calculations
  const totalPages = Math.ceil(filteredData.length / itemsPerPage);
  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredData.slice(indexOfFirstItem, indexOfLastItem);

  const handlePageChange = (pageNumber) => {
    if (pageNumber >= 1 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
    }
  };

  const handleSearchSelect = (option) => {
    setSearchBy(option);
    setShowDropdown(false);
  };

  // Date Picker Logic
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
      setCurrentPage(1); 
    }
  };

  const clearDateFilters = () => {
    setFromDate(null);
    setToDate(null);
    setCurrentPage(1);
  };

  const formatDateDisplay = (date) => {
    if (!date) return "";
    const day = date.getDate().toString().padStart(2, "0");
    const month = (date.getMonth() + 1).toString().padStart(2, "0");
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  };

  // Pagination Render Logic
  const renderPaginationNumbers = () => {
    const pageNumbers = [];
    if (totalPages <= 6) {
      for (let i = 1; i <= totalPages; i++) {
        pageNumbers.push(i);
      }
    } else {
      pageNumbers.push(1);
      if (currentPage > 3) pageNumbers.push("...");
      
      let startPage = Math.max(2, currentPage - 1);
      let endPage = Math.min(totalPages - 1, currentPage + 1);
      
      if (currentPage <= 3) endPage = 4;
      if (currentPage >= totalPages - 2) startPage = totalPages - 3;
      
      for (let i = startPage; i <= endPage; i++) {
        pageNumbers.push(i);
      }
      
      if (currentPage < totalPages - 2) pageNumbers.push("...");
      pageNumbers.push(totalPages);
    }

    return pageNumbers.map((item, index) => {
      if (item === "...") {
        return (
          <Text key={`ellipsis-${index}`} style={styles.ellipsisText}>...</Text>
        );
      }
      return (
        <TouchableOpacity
          key={item}
          style={[
            styles.pageNumberBox,
            currentPage === item && styles.activePageBox,
          ]}
          onPress={() => handlePageChange(item)}
        >
          <Text style={[
            styles.pageNumberText,
            currentPage === item && styles.activePageText,
          ]}>
            {item}
          </Text>
        </TouchableOpacity>
      );
    });
  };

  const handleRefresh = () => {
    setCurrentPage(1);
    fetchCandidates();
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color="#4F7EDC" />
        <Text style={styles.loadingText}>Fetching Candidates...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
  barStyle="dark-content"
  backgroundColor="#fff"
  translucent={false}
/>
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation && navigation.goBack()} style={styles.backButton}>
          <Icon name="arrow-back" size={24} color="#000" />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Icon name="document-text-outline" size={24} color="#4F7EDC" />
          <Text style={styles.headerTitle}>Uploaded List</Text>
        </View>
        <TouchableOpacity onPress={handleRefresh} style={styles.refreshButton}>
          <Icon name="refresh-outline" size={24} color="#4F7EDC" />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.contentContainer} showsVerticalScrollIndicator={false}>
        
        {/* Date Search Section */}
        <Text style={styles.sectionTitle}>Filter by Date</Text>
        <View style={styles.dateRow}>
          {/* FROM Date */}
          <View style={styles.dateInputContainer}>
            <Text style={styles.inputLabel}>From</Text>
            <TouchableOpacity 
              style={styles.dateBox} 
              onPress={() => openDatePicker("from")}
            >
              <Text style={styles.dateText}>
                {fromDate ? formatDateDisplay(fromDate) : "DD-MM-YYYY"}
              </Text>
              <Icon name="calendar-outline" size={20} color="#4F7EDC" />
            </TouchableOpacity>
          </View>

          {/* TO Date */}
          <View style={styles.dateInputContainer}>
            <Text style={styles.inputLabel}>To</Text>
            <TouchableOpacity 
              style={styles.dateBox}
              onPress={() => openDatePicker("to")}
            >
              <Text style={styles.dateText}>
                {toDate ? formatDateDisplay(toDate) : "DD-MM-YYYY"}
              </Text>
              <Icon name="calendar-outline" size={20} color="#4F7EDC" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Clear Date Filters */}
        {(fromDate || toDate) && (
          <TouchableOpacity style={styles.clearDateButton} onPress={clearDateFilters}>
            <Icon name="close-circle-outline" size={16} color="#FF3B30" />
            <Text style={styles.clearDateText}>Clear Date Filters</Text>
          </TouchableOpacity>
        )}

        {/* Search By Section */}
        <View style={styles.searchSection}>
          <Text style={styles.inputLabel}>Search By:</Text>
          <View style={styles.searchControlsRow}>
            <TouchableOpacity
              style={styles.dropdownButton}
              onPress={() => setShowDropdown(!showDropdown)}
            >
              <Text style={styles.dropdownText}>{searchBy}</Text>
              <Icon name="chevron-down" size={18} color="#4F7EDC" />
            </TouchableOpacity>
            <TextInput
              style={styles.searchInput}
              placeholder={`Search by ${searchBy}...`}
              placeholderTextColor="#9CA3AF"
              value={searchText}
              onChangeText={(text) => {
                setSearchText(text);
                setCurrentPage(1);
              }}
            />
          </View>
          {showDropdown && (
            <View style={styles.dropdownList}>
              {searchOptions.map((option) => (
                <TouchableOpacity
                  key={option}
                  style={styles.dropdownItem}
                  onPress={() => handleSearchSelect(option)}
                >
                  <Text style={styles.dropdownItemText}>{option}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Results Count */}
        <Text style={styles.resultsCount}>
          Showing {currentItems.length} of {filteredData.length} records
        </Text>

        {/* Table */}
        <View style={styles.tableContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={true}>
            <View>
              {/* Table Header */}
              <View style={[styles.tableRow, styles.tableHeader]}>
                <Text style={[styles.cell, styles.headerCell, { width: 50 }]}>#</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 90 }]}>Date</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 120 }]}>Name</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 120 }]}>Aadhar</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 100 }]}>Mobile</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 100 }]}>State</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 100 }]}>District</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 120 }]}>Skill</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 120 }]}>Trade</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 150 }]}>Preferred Site</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 120 }]}>Tent. Join Date</Text>
              </View>

              {/* Table Body */}
              {currentItems.length > 0 ? (
                currentItems.map((item, index) => {
                  const isEven = index % 2 === 0;
                  const serialNumber = (currentPage - 1) * itemsPerPage + index + 1;

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.tableRow,
                        isEven ? styles.rowEven : styles.rowOdd,
                      ]}
                    >
                      <Text style={[styles.cell, { width: 50 }]}>{serialNumber}</Text>
                      <Text style={[styles.cell, { width: 90 }]}>{item.date}</Text>
                      <Text style={[styles.cell, { width: 120, fontWeight: "600" }]}>{item.name}</Text>
                      <Text style={[styles.cell, { width: 120 }]}>{item.aadhar}</Text>
                      <Text style={[styles.cell, { width: 100 }]}>{item.mobile}</Text>
                      <Text style={[styles.cell, { width: 100 }]}>{item.state}</Text>
                      <Text style={[styles.cell, { width: 100 }]}>{item.district}</Text>
                      <Text style={[styles.cell, { width: 120 }]}>{item.skill}</Text>
                      <Text style={[styles.cell, { width: 120 }]}>{item.specialSkill}</Text>
                      <Text style={[styles.cell, { width: 150 }]}>{item.siteName}</Text>
                      <Text style={[styles.cell, { width: 120 }]}>{item.joiningDate}</Text>
                    </View>
                  );
                })
              ) : (
                <View style={styles.noDataContainer}>
                  <Icon name="document-text-outline" size={40} color="#ccc" />
                  <Text style={styles.noDataText}>No records found</Text>
                  <TouchableOpacity style={styles.retryButton} onPress={fetchCandidates}>
                    <Text style={styles.retryButtonText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </ScrollView>
        </View>

        {/* Pagination */}
        {filteredData.length > 0 && (
          <View style={styles.paginationContainer}>
            <TouchableOpacity
              onPress={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
            >
              <Text style={[styles.pageLink, currentPage === 1 && styles.disabledText]}>
                Previous
              </Text>
            </TouchableOpacity>

            <View style={styles.pageNumbers}>
              {renderPaginationNumbers()}
            </View>

            <TouchableOpacity
              onPress={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
            >
              <Text style={[styles.pageLink, currentPage === totalPages && styles.disabledText]}>
                Next
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Close Button */}
        <TouchableOpacity 
          style={styles.closeButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.closeButtonText}>Close</Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Date Picker Component */}
      {showDatePicker && (
        <DateTimePicker
          value={datePickerType === 'from' ? (fromDate || new Date()) : (toDate || new Date())}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={handleDateChange}
          maximumDate={new Date()}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F8FC",
    
  },
  centerContent: {
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: '#555',
    fontSize: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#fff",
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  backButton: {
    padding: 8,
  },
  refreshButton: {
    padding: 8,
  },
  headerTitleContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#000",
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1F2937",
    marginBottom: 12,
  },
  dateRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  dateInputContainer: {
    width: "48%",
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#4B5563",
    marginBottom: 4,
  },
  dateBox: {
    flexDirection: "row", 
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: "#4F7EDC",
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: "#fff",
  },
  dateText: {
    color: "#333",
    fontSize: 14,
  },
  clearDateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    marginBottom: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  clearDateText: {
    color: '#FF3B30',
    fontSize: 13,
    marginLeft: 4,
    fontWeight: '500',
  },
  searchSection: {
    marginBottom: 16,
    zIndex: 10,
  },
  searchControlsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    gap: 10,
  },
  dropdownButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "#4F7EDC",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#E6F0FA",
    width: 120,
  },
  dropdownText: {
    color: "#333",
    fontWeight: "600",
  },
  dropdownList: {
    position: "absolute",
    top: 75,
    left: 0,
    width: 120,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 8,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    zIndex: 100,
  },
  dropdownItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  dropdownItemText: {
    color: "#333",
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#fff",
    color: "#000",
  },
  resultsCount: {
    fontSize: 13,
    color: "#6B7280",
    marginBottom: 8,
    fontWeight: "500",
  },
  tableContainer: {
    backgroundColor: "#fff",
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    marginBottom: 20,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  tableHeader: {
    backgroundColor: "#4F7EDC",
    borderBottomWidth: 0,
  },
  rowOdd: {
    backgroundColor: "#fff",
  },
  rowEven: {
    backgroundColor: "#F9FAFB",
  },
  cell: {
    fontSize: 13,
    color: "#1F2937",
    paddingHorizontal: 6,
  },
  headerCell: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
  },
  noDataContainer: {
    padding: 40,
    alignItems: "center",
    width: 800,
  },
  noDataText: {
    color: "#9CA3AF",
    fontSize: 16,
    marginTop: 8,
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: "#4F7EDC",
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 6,
  },
  retryButtonText: {
    color: "#fff",
    fontWeight: "600",
  },
  paginationContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 10,
    marginBottom: 20,
    flexWrap: 'wrap',
  },
  pageLink: {
    color: "#4F7EDC",
    fontWeight: "700",
    fontSize: 14,
    marginHorizontal: 8,
  },
  disabledText: {
    color: "#D1D5DB",
  },
  pageNumbers: {
    flexDirection: "row",
    gap: 4,
    alignItems: 'center',
  },
  pageNumberBox: {
    width: 32,
    height: 32,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "transparent",
  },
  activePageBox: {
    backgroundColor: "#4F7EDC",
    borderColor: "#4F7EDC",
  },
  pageNumberText: {
    color: "#4B5563",
    fontWeight: "600",
    fontSize: 13,
  },
  activePageText: {
    color: "#fff",
  },
  ellipsisText: {
    color: "#6B7280",
    fontSize: 14,
    fontWeight: "600",
    marginHorizontal: 2,
    paddingBottom: 5,
  },
  closeButton: {
    backgroundColor: "#EF4444", 
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 20,
    marginHorizontal: 20,
    elevation: 3,
    shadowColor: "#EF4444",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  closeButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});

export default UploadedListScreen;