import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  StatusBar,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert
} from "react-native";
import Icon from "react-native-vector-icons/Ionicons";
import DateTimePicker from "@react-native-community/datetimepicker";

const UploadedListScreen = ({ navigation, route }) => {
  // 1. Extract Token from Navigation Params
  const { token } = route.params || { token: null };

  // 2. State Management
  const [candidates, setCandidates] = useState([]); // Stores API Data
  const [loading, setLoading] = useState(true);
  
  const [searchText, setSearchText] = useState("");
  const [searchBy, setSearchBy] = useState("Location"); 
  const [showDropdown, setShowDropdown] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  
  // Date Picker States
  const [fromDate, setFromDate] = useState(null);
  const [toDate, setToDate] = useState(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [datePickerType, setDatePickerType] = useState("from");

  const itemsPerPage = 8;
  
  const searchOptions = ["Name", "Location", "Skill", "Mobile", "Aadhar"];

  // 3. API URL Helper
  const API_URL = Platform.OS === 'android' 
    ? 'http://192.168.23.80:5000/api/auth/candidates_list' 
    : 'http://127.0.0.1:5000/api/auth/candidates_list';

  // 4. Fetch Data on Mount
  useEffect(() => {
    fetchCandidates();
  }, []);

  const fetchCandidates = async () => {
    try {
      const response = await fetch(API_URL, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`, 
        },
      });

      const result = await response.json();

      if (response.ok && result.status) {
        const mappedData = result.data.map(item => {
          return {
            id: item.id.toString(),
            name: item.name || "-",
            aadhar: item.aadhaar_no || "-", 
            mobile: item.mobile || "-",
            
            // Separate fields for Table Display
            state: item.state || "-",
            district: item.district || "-",
            
            // Combined field for Search Logic
            location: `${item.district || ""} ${item.state || ""}`.trim(),

            skill: item.skill || "-",
            specialSkill: item.special_skill || "-",

            // Creation date
            date: formatISODate(item.created_at), 
            rawDate: new Date(item.created_at),
            
            // Tentative Joining Date
            joiningDate: item.tent_join_date ? formatISODate(item.tent_join_date) : "-" 
          };
        });

        setCandidates(mappedData);
      } else {
        console.log("API Error:", result.message);
        Alert.alert("Error", "Failed to fetch list");
      }
    } catch (error) {
      console.error("Network Error:", error);
      Alert.alert("Error", "Check network connection");
    } finally {
      setLoading(false);
    }
  };

  // ==========================================================
  // == UPDATED HELPER: ISO Date to DD-MM-YYYY ==
  // ==========================================================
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

  // ================= Filtering Logic =================
  const filteredData = candidates.filter((item) => {
    let matchesSearch = true;
    if (searchText) {
      const valueToCheck = item[searchBy.toLowerCase()]
        ? item[searchBy.toLowerCase()].toString()
        : "";
      matchesSearch = valueToCheck.toLowerCase().includes(searchText.toLowerCase());
    }

    let matchesDate = true;
    if (fromDate || toDate) {
      const itemDate = item.rawDate; 
      const checkDate = new Date(itemDate);
      checkDate.setHours(0,0,0,0);
      
      if (fromDate) {
        const from = new Date(fromDate);
        from.setHours(0,0,0,0);
        if (checkDate < from) matchesDate = false;
      }
      if (toDate && matchesDate) {
        const to = new Date(toDate);
        to.setHours(0,0,0,0);
        if (checkDate > to) matchesDate = false;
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

  // ================= Date Picker Logic =================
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

  const formatDateDisplay = (date) => {
    if (!date) return "";
    const day = date.getDate().toString().padStart(2, "0");
    const month = (date.getMonth() + 1).toString().padStart(2, "0");
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  };

  // ================= Pagination Render Logic =================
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

  if (loading) {
      return (
          <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
              <ActivityIndicator size="large" color="#4F7EDC" />
              <Text style={{ marginTop: 10, color: '#555' }}>Fetching Candidates...</Text>
          </View>
      );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation && navigation.goBack()}>
          <Icon name="arrow-back" size={24} color="#000" />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Icon name="document-text-outline" size={24} color="#4F7EDC" />
          <Text style={styles.headerTitle}>Uploaded List</Text>
        </View>
        <Icon size={24} color="#5A2D82" />
      </View>

      <ScrollView style={styles.contentContainer} showsVerticalScrollIndicator={false}>
        
        {/* Date Search Section */}
        <Text style={styles.sectionTitle}>Date Search</Text>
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

        {/* Table */}
        <View style={styles.tableContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={true}>
            <View>
              {/* Table Header */}
              <View style={[styles.tableRow, styles.tableHeader]}>
                <Text style={[styles.cell, styles.headerCell, { width: 50 }]}>SL No</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 100 }]}>Date</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 120 }]}>Name</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 120 }]}>Aadhar</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 100 }]}>Mobile No</Text>
                
                <Text style={[styles.cell, styles.headerCell, { width: 100 }]}>State</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 100 }]}>District</Text>
                
                <Text style={[styles.cell, styles.headerCell, { width: 100 }]}>Skill</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 120 }]}>Trade</Text>
                <Text style={[styles.cell, styles.headerCell, { width: 130 }]}>Tent. Join Date</Text>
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
                      <Text style={[styles.cell, { width: 100 }]}>{item.date}</Text>
                      <Text style={[styles.cell, { width: 120, fontWeight: "700" }]}>{item.name}</Text>
                      <Text style={[styles.cell, { width: 120 }]}>{item.aadhar}</Text>
                      <Text style={[styles.cell, { width: 100 }]}>{item.mobile}</Text>
                      
                      <Text style={[styles.cell, { width: 100 }]}>{item.state}</Text>
                      <Text style={[styles.cell, { width: 100 }]}>{item.district}</Text>
                      
                      <Text style={[styles.cell, { width: 100 }]}>{item.skill}</Text>
                      <Text style={[styles.cell, { width: 120 }]}>{item.specialSkill}</Text>
                      <Text style={[styles.cell, { width: 130 }]}>{item.joiningDate}</Text>
                    </View>
                  );
                })
              ) : (
                <View style={styles.noDataContainer}>
                  <Text style={styles.noDataText}>No records found</Text>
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

            <View style={styles.pageNumbers}>{renderPaginationNumbers()}</View>

            <TouchableOpacity
              onPress={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
            >
              <Text style={[styles.pageLink, currentPage === totalPages && styles.disabledText]}>
                Next |
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* CLOSE BUTTON */}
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
          value={(datePickerType === 'from' ? fromDate : toDate) || new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={handleDateChange}
          maximumDate={new Date()} 
        />
      )}
    </SafeAreaView>
  );
};

export default UploadedListScreen;

/* ================= Styles ================= */
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F8FC",
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight : 0,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 15,
    backgroundColor: "#fff",
    elevation: 2,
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
    color: "#000",
    marginBottom: 10,
  },
  dateRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  dateInputContainer: {
    width: "48%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: "#333",
  },
  dateBox: {
    flex: 1,
    flexDirection: "row", 
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: "#4F7EDC",
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: "#fff",
  },
  dateText: {
    color: "#333",
    fontSize: 14,
  },
  searchSection: {
    marginBottom: 20,
    zIndex: 10,
  },
  searchControlsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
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
    paddingVertical: 10,
    backgroundColor: "#E6F0FA",
    width: 130,
  },
  dropdownText: {
    color: "#333",
    fontWeight: "600",
  },
  dropdownList: {
    position: "absolute",
    top: 70,
    left: 0,
    width: 130,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    elevation: 5,
    zIndex: 100,
  },
  dropdownItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  dropdownItemText: {
    color: "#333",
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#fff",
    color: "#000",
  },
  tableContainer: {
    backgroundColor: "#fff",
    borderRadius: 8,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E0E0E0",
    marginBottom: 20,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  tableHeader: {
    backgroundColor: "#4F7EDC",
  },
  rowOdd: {
    backgroundColor: "#fff",
  },
  rowEven: {
    backgroundColor: "#EBF3FC",
  },
  cell: {
    fontSize: 14,
    color: "#333",
    paddingHorizontal: 5,
  },
  headerCell: {
    color: "#fff",
    fontWeight: "700",
  },
  noDataContainer: {
    padding: 20,
    alignItems: "center",
    width: 600,
  },
  noDataText: {
    color: "#888",
    fontStyle: "italic",
  },
  paginationContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 10,
  },
  pageLink: {
    color: "#4F7EDC",
    fontWeight: "700",
    fontSize: 16,
    marginHorizontal: 10,
  },
  disabledText: {
    color: "#ccc",
  },
  pageNumbers: {
    flexDirection: "row",
    gap: 6,
    alignItems: 'center',
  },
  pageNumberBox: {
    width: 32,
    height: 32,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "transparent",
  },
  activePageBox: {
    backgroundColor: "#4F7EDC",
  },
  pageNumberText: {
    color: "#333",
    fontWeight: "600",
  },
  activePageText: {
    color: "#fff",
  },
  ellipsisText: {
    color: "#333",
    fontSize: 14,
    fontWeight: "600",
    marginHorizontal: 2,
    paddingBottom: 5,
  },
  closeButton: {
    backgroundColor: "#ee5050ff", 
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 30,
    marginHorizontal: 40,
    elevation: 3,
  },
  closeButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});