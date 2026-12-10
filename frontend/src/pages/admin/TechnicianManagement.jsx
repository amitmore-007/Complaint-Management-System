import React, { useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  Wrench,
  Search,
  UserCheck,
  UserX,
  Trash2,
  Pencil,
  Phone,
  Calendar,
  Activity,
  AlertTriangle,
  CheckCircle,
  Link2,
  Copy,
  Check,
  X,
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import DashboardLayout from "../../components/layout/DashboardLayout";
import {
  useAdminTechnicians,
  useCreateTechnician,
  useDeleteUser,
  useToggleUserStatus,
  useUpdateTechnician,
} from "../../hooks/useAdmin";
import { endpoints } from "../../api/endpoints";
import api from "../../lib/axios";

const PORTAL_ORIGIN = window.location.origin;

const TechnicianManagement = () => {
  const { isDarkMode } = useTheme();
  const [searchTerm, setSearchTerm] = useState("");
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [actionLoading, setActionLoading] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedTechnician, setSelectedTechnician] = useState(null);
  const [formData, setFormData] = useState({ name: "", phoneNumber: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);

  // attendance link modal
  const [showLinkModal, setShowLinkModal]         = useState(false);
  const [linkTechnician, setLinkTechnician]       = useState(null);
  const [linkPin, setLinkPin]                     = useState('');
  const [linkError, setLinkError]                 = useState('');
  const [linkLoading, setLinkLoading]             = useState(false);
  const [generatedUrl, setGeneratedUrl]           = useState('');
  const [copied, setCopied]                       = useState(false);
  const [revokeLoading, setRevokeLoading]         = useState(false);

  const techniciansQuery = useAdminTechnicians({
    page: pagination.page,
    limit: 10,
    search: searchTerm || undefined,
  });

  const technicians = techniciansQuery.data?.technicians ?? [];
  const paginationInfo = techniciansQuery.data?.pagination ?? pagination;

  const toggleUserStatusMutation = useToggleUserStatus();
  const deleteUserMutation = useDeleteUser();
  const createTechnicianMutation = useCreateTechnician();
  const updateTechnicianMutation = useUpdateTechnician();

  const toggleUserStatus = async (userId, newStatus) => {
    try {
      setActionLoading(userId);
      await toggleUserStatusMutation.mutateAsync({
        userId,
        isActive: newStatus,
      });
    } catch (error) {
      console.error("Failed to toggle user status:", error);
    } finally {
      setActionLoading(null);
    }
  };

  const deleteUser = async (userId) => {
    try {
      setActionLoading(userId);
      await deleteUserMutation.mutateAsync(userId);
      setShowDeleteModal(null);
    } catch (error) {
      console.error("Failed to delete user:", error);
      alert(error.response?.data?.message || "Failed to delete user");
    } finally {
      setActionLoading(null);
    }
  };

  const createTechnician = async (e) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      await createTechnicianMutation.mutateAsync(formData);

      setShowCreateModal(false);
      setFormData({ name: "", phoneNumber: "" });
    } catch (error) {
      console.error("Create technician error:", error);
      alert(error.response?.data?.message || "Failed to create technician");
    } finally {
      setIsSubmitting(false);
    }
  };

  const updateTechnician = async (e) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      await updateTechnicianMutation.mutateAsync({
        technicianId: selectedTechnician._id,
        payload: formData,
      });

      setShowEditModal(false);
      setSelectedTechnician(null);
      setFormData({ name: "", phoneNumber: "" });
    } catch (error) {
      console.error("Update technician error:", error);
      alert(error.response?.data?.message || "Failed to update technician");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditModal = (technician) => {
    setSelectedTechnician(technician);
    setFormData({ name: technician.name, phoneNumber: technician.phoneNumber });
    setShowEditModal(true);
  };

  const openLinkModal = (technician) => {
    setLinkTechnician(technician);
    setLinkPin('');
    setLinkError('');
    setGeneratedUrl('');
    setCopied(false);
    setShowLinkModal(true);
  };

  const closeLinkModal = () => {
    setShowLinkModal(false);
    setLinkTechnician(null);
    setLinkPin('');
    setLinkError('');
    setGeneratedUrl('');
  };

  const handleGenerateLink = async () => {
    if (!/^\d{4}$/.test(linkPin)) { setLinkError('PIN must be exactly 4 digits.'); return; }
    setLinkError('');
    setLinkLoading(true);
    try {
      const { data } = await api.post(
        endpoints.adminUsers.attendanceToken(linkTechnician._id),
        { userRole: 'technician', pin: linkPin }
      );
      const fullUrl = `${PORTAL_ORIGIN}${data.portalPath}`;
      setGeneratedUrl(fullUrl);
      setLinkPin('');
      techniciansQuery.refetch();
    } catch (err) {
      setLinkError(err?.response?.data?.message || 'Failed to generate link.');
    } finally {
      setLinkLoading(false);
    }
  };

  const handleRevokeLink = async () => {
    if (!window.confirm(`Revoke attendance link for ${linkTechnician.name}? Their current link will stop working immediately.`)) return;
    setRevokeLoading(true);
    try {
      await api.delete(
        endpoints.adminUsers.attendanceToken(linkTechnician._id),
        { data: { userRole: 'technician' } }
      );
      techniciansQuery.refetch();
      closeLinkModal();
    } catch (err) {
      alert(err?.response?.data?.message || 'Failed to revoke link.');
    } finally {
      setRevokeLoading(false);
    }
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(generatedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSearch = (e) => {
    setSearchTerm(e.target.value);
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  if (techniciansQuery.isLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1
              className={`text-2xl sm:text-3xl font-bold ${
                isDarkMode ? "text-white" : "text-gray-900"
              }`}
            >
              Technician Management
            </h1>
            <p
              className={`mt-2 text-sm sm:text-base ${
                isDarkMode ? "text-gray-400" : "text-gray-600"
              }`}
            >
              Manage all registered technicians
            </p>
          </div>

          <button
            onClick={() => setShowCreateModal(true)}
            className="w-full sm:w-auto bg-blue-600 text-white px-4 py-2 text-sm rounded-lg hover:bg-blue-700 flex items-center justify-center space-x-2"
          >
            <Wrench className="h-4 w-4" />
            <span>Add Technician</span>
          </button>
        </div>

        {/* Search and Filters */}
        <div
          className={`p-6 rounded-2xl border ${
            isDarkMode
              ? "bg-[#111] border-white/10"
              : "bg-white border-gray-200"
          }`}
        >
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search
                className={`absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 ${
                  isDarkMode ? "text-gray-400" : "text-gray-500"
                }`}
              />
              <input
                type="text"
                placeholder="Search by name or phone number..."
                autoComplete="off"
                value={searchTerm}
                onChange={handleSearch}
                className={`w-full pl-10 pr-4 py-2 text-sm rounded-lg border focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                  isDarkMode
                    ? "bg-white/10 border-white/10 text-white placeholder-gray-400"
                    : "bg-white border-gray-300 text-gray-900 placeholder-gray-500"
                }`}
              />
            </div>
          </div>
        </div>

        {/* Technicians List */}
        <div
          className={`rounded-2xl border ${
            isDarkMode
              ? "bg-[#111] border-white/10"
              : "bg-white border-gray-200"
          }`}
        >
          <div className="p-6">
            <div className="flex items-center space-x-3 mb-6">
              <Wrench
                className={`h-6 w-6 ${
                  isDarkMode ? "text-purple-400" : "text-purple-600"
                }`}
              />
              <h2
                className={`text-xl font-semibold ${
                  isDarkMode ? "text-white" : "text-gray-900"
                }`}
              >
                All Technicians ({paginationInfo.total})
              </h2>
            </div>

            {technicians.length === 0 ? (
              <div className="text-center py-12">
                <Wrench
                  className={`h-12 w-12 mx-auto mb-4 ${
                    isDarkMode ? "text-gray-600" : "text-gray-400"
                  }`}
                />
                <p
                  className={`text-lg font-medium ${
                    isDarkMode ? "text-gray-400" : "text-gray-600"
                  }`}
                >
                  No technicians found
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {technicians.map((technician, index) => (
                  <motion.div
                    key={technician._id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.1 }}
                    className={`p-4 rounded-xl border ${
                      isDarkMode
                        ? "bg-white/5 border-white/10"
                        : "bg-gray-50 border-gray-200"
                    } transition-all duration-200`}
                  >
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      <div className="flex items-start sm:items-center space-x-3 sm:space-x-4 w-full sm:w-auto">
                        <div
                          className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center flex-shrink-0 ${
                            technician.isActive
                              ? "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400"
                              : "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400"
                          }`}
                        >
                          <Wrench className="h-5 w-5 sm:h-6 sm:w-6" />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 sm:space-x-3">
                            <h3
                              className={`font-semibold text-sm sm:text-base ${
                                isDarkMode ? "text-white" : "text-gray-900"
                              }`}
                            >
                              {technician.name}
                            </h3>
                            <span
                              className={`px-2 py-1 text-xs font-medium rounded-full ${
                                technician.isActive
                                  ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
                                  : "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400"
                              }`}
                            >
                              {technician.isActive ? "Active" : "Inactive"}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 sm:gap-4 mt-2 text-xs sm:text-sm">
                            <span
                              className={`flex items-center space-x-1 ${
                                isDarkMode ? "text-gray-400" : "text-gray-600"
                              }`}
                            >
                              <Phone className="h-4 w-4" />
                              <span>{technician.phoneNumber}</span>
                            </span>
                            {technician.activeAssignments > 0 ? (
                              <Link
                                to={`/admin/complaints?technician=${technician._id}&status=unresolved`}
                                title="View the open complaints assigned to this technician"
                                className={`flex items-center space-x-1 font-medium underline underline-offset-2 ${
                                  isDarkMode
                                    ? "text-orange-400 hover:text-orange-300"
                                    : "text-orange-600 hover:text-orange-700"
                                }`}
                              >
                                <Activity className="h-4 w-4" />
                                <span>{technician.activeAssignments} active</span>
                              </Link>
                            ) : (
                              <span
                                className={`flex items-center space-x-1 ${
                                  isDarkMode ? "text-gray-400" : "text-gray-600"
                                }`}
                              >
                                <Activity className="h-4 w-4" />
                                <span>{technician.activeAssignments} active</span>
                              </span>
                            )}
                            <span
                              className={`flex items-center space-x-1 ${
                                isDarkMode ? "text-gray-400" : "text-gray-600"
                              }`}
                            >
                              <CheckCircle className="h-4 w-4" />
                              <span>
                                {technician.completedAssignments} completed
                              </span>
                            </span>
                            <span
                              className={`flex items-center space-x-1 ${
                                isDarkMode ? "text-gray-400" : "text-gray-600"
                              }`}
                            >
                              <Calendar className="h-4 w-4" />
                              <span>
                                Joined{" "}
                                {new Date(
                                  technician.createdAt
                                ).toLocaleDateString()}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <button
                          onClick={() =>
                            toggleUserStatus(
                              technician._id,
                              !technician.isActive
                            )
                          }
                          disabled={actionLoading === technician._id}
                          className={`flex-1 sm:flex-none px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                            technician.isActive
                              ? "bg-yellow-100 text-yellow-800 hover:bg-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-400 dark:hover:bg-yellow-900/50"
                              : "bg-green-100 text-green-800 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50"
                          }`}
                        >
                          {actionLoading === technician._id ? (
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current mx-auto"></div>
                          ) : (
                            <>
                              {technician.isActive ? (
                                <>
                                  <UserX className="h-4 w-4 inline mr-1" />
                                  <span className="hidden sm:inline">
                                    Disable
                                  </span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-4 w-4 inline mr-1" />
                                  <span className="hidden sm:inline">
                                    Enable
                                  </span>
                                </>
                              )}
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(technician)}
                          disabled={actionLoading === technician._id}
                          title="Edit technician"
                          className="px-3 py-2 bg-blue-100 text-blue-800 hover:bg-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50 rounded-lg text-xs sm:text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => openLinkModal(technician)}
                          title="Attendance link"
                          className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                            technician.hasAttendanceToken
                              ? 'bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50'
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-white/10 dark:text-gray-400 dark:hover:bg-white/20'
                          }`}
                        >
                          <Link2 className="h-4 w-4" />
                        </button>

                        <button
                          onClick={() => setShowDeleteModal(technician)}
                          disabled={
                            actionLoading === technician._id ||
                            technician.activeAssignments > 0
                          }
                          className="px-3 py-2 bg-red-100 text-red-800 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50 rounded-lg text-xs sm:text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          title={
                            technician.activeAssignments > 0
                              ? "Cannot delete technician with active assignments. Click \"active\" to view and reassign them."
                              : ""
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}

            {/* Pagination */}
            {paginationInfo.pages > 1 && (
              <div className="flex justify-center mt-8 space-x-2">
                {[...Array(paginationInfo.pages)].map((_, i) => (
                  <button
                    key={i + 1}
                    onClick={() =>
                      setPagination((prev) => ({ ...prev, page: i + 1 }))
                    }
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      pagination.page === i + 1
                        ? "bg-primary-600 text-white"
                        : isDarkMode
                        ? "bg-white/10 text-gray-300 hover:bg-white/20"
                        : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Create Technician Modal */}
        {showCreateModal && (
          <div
            className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
            onClick={() => { setShowCreateModal(false); setFormData({ name: "", phoneNumber: "" }); }}
          >
            <div
              className={`p-6 rounded-2xl max-w-md w-full mx-4 my-4 max-h-[95vh] overflow-y-auto ${
                isDarkMode ? "bg-[#111]" : "bg-white"
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <h3
                className={`text-lg font-semibold mb-4 ${
                  isDarkMode ? "text-white" : "text-gray-900"
                }`}
              >
                Add New Technician
              </h3>

              <form onSubmit={createTechnician} className="space-y-4">
                <div>
                  <label
                    className={`block text-sm font-medium mb-2 ${
                      isDarkMode ? "text-gray-300" : "text-gray-700"
                    }`}
                  >
                    Name
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    className={`w-full px-4 py-2 border rounded-lg ${
                      isDarkMode
                        ? "bg-[#1a1a1a] border-white/10 text-white"
                        : "bg-white border-gray-300 text-gray-900"
                    }`}
                    required
                  />
                </div>

                <div>
                  <label
                    className={`block text-sm font-medium mb-2 ${
                      isDarkMode ? "text-gray-300" : "text-gray-700"
                    }`}
                  >
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={formData.phoneNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, phoneNumber: e.target.value })
                    }
                    className={`w-full px-4 py-2 border rounded-lg ${
                      isDarkMode
                        ? "bg-[#1a1a1a] border-white/10 text-white"
                        : "bg-white border-gray-300 text-gray-900"
                    }`}
                    required
                  />
                </div>

                <div className="flex space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateModal(false);
                      setFormData({ name: "", phoneNumber: "" });
                    }}
                    className={`flex-1 px-4 py-2 border rounded-lg ${
                      isDarkMode
                        ? "border-blue-600/30 text-blue-400 hover:bg-blue-600/10"
                        : "border-gray-300 text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                  >
                    {isSubmitting ? "Creating..." : "Create"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Technician Modal */}
        {showEditModal && (
          <div
            className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
            onClick={() => { setShowEditModal(false); setSelectedTechnician(null); setFormData({ name: "", phoneNumber: "" }); }}
          >
            <div
              className={`p-6 rounded-2xl max-w-md w-full mx-4 my-4 max-h-[95vh] overflow-y-auto ${
                isDarkMode ? "bg-[#111]" : "bg-white"
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <h3
                className={`text-lg font-semibold mb-4 ${
                  isDarkMode ? "text-white" : "text-gray-900"
                }`}
              >
                Edit Technician
              </h3>

              <form onSubmit={updateTechnician} className="space-y-4">
                <div>
                  <label
                    className={`block text-sm font-medium mb-2 ${
                      isDarkMode ? "text-gray-300" : "text-gray-700"
                    }`}
                  >
                    Name
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    className={`w-full px-4 py-2 border rounded-lg ${
                      isDarkMode
                        ? "bg-[#1a1a1a] border-white/10 text-white"
                        : "bg-white border-gray-300 text-gray-900"
                    }`}
                    required
                  />
                </div>

                <div>
                  <label
                    className={`block text-sm font-medium mb-2 ${
                      isDarkMode ? "text-gray-300" : "text-gray-700"
                    }`}
                  >
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={formData.phoneNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, phoneNumber: e.target.value })
                    }
                    className={`w-full px-4 py-2 border rounded-lg ${
                      isDarkMode
                        ? "bg-[#1a1a1a] border-white/10 text-white"
                        : "bg-white border-gray-300 text-gray-900"
                    }`}
                    required
                  />
                </div>

                <div className="flex space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEditModal(false);
                      setSelectedTechnician(null);
                      setFormData({ name: "", phoneNumber: "" });
                    }}
                    className={`flex-1 px-4 py-2 border rounded-lg ${
                      isDarkMode
                        ? "border-blue-600/30 text-blue-400 hover:bg-blue-600/10"
                        : "border-gray-300 text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                  >
                    {isSubmitting ? "Updating..." : "Update"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Attendance Link Modal */}
        {showLinkModal && linkTechnician && (
          <div
            className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
            onClick={closeLinkModal}
          >
            <div
              className={`p-6 rounded-2xl max-w-md w-full mx-4 ${isDarkMode ? 'bg-[#111]' : 'bg-white'}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2">
                  <Link2 className={`h-5 w-5 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`} />
                  <h3 className={`text-lg font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    Attendance Link
                  </h3>
                </div>
                <button onClick={closeLinkModal} className={`p-1 rounded-lg ${isDarkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}>
                  <X className="h-5 w-5" />
                </button>
              </div>

              <p className={`text-sm mb-5 ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                <span className="font-semibold">{linkTechnician.name}</span> will use this link to mark attendance without logging in. Set a 4-digit PIN they will use to access it.
              </p>

              {/* Generated URL display */}
              {generatedUrl && (
                <div className={`mb-5 p-3 rounded-xl border ${isDarkMode ? 'bg-green-950/30 border-green-500/30' : 'bg-green-50 border-green-200'}`}>
                  <p className={`text-xs font-medium mb-2 ${isDarkMode ? 'text-green-400' : 'text-green-700'}`}>
                    Link generated. Share this with the employee along with their PIN.
                  </p>
                  <div className="flex items-center gap-2">
                    <p className={`text-xs font-mono flex-1 truncate ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      {generatedUrl}
                    </p>
                    <button
                      onClick={handleCopyUrl}
                      className={`flex-shrink-0 p-1.5 rounded-lg transition-colors ${isDarkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-gray-100 text-gray-600'}`}
                      title="Copy link"
                    >
                      {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* PIN form */}
              <div className="space-y-3">
                <label className={`block text-sm font-medium ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  {generatedUrl ? 'Set a new PIN (to regenerate link)' : 'Set a 4-digit PIN'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="4-digit PIN"
                  autoComplete="new-password"
                  value={linkPin}
                  onChange={(e) => { setLinkPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setLinkError(''); }}
                  className={`w-full px-4 py-2.5 border rounded-xl text-base font-mono tracking-widest ${
                    isDarkMode ? 'bg-[#1a1a1a] border-white/10 text-white placeholder-gray-600' : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400'
                  }`}
                />
                {linkError && <p className="text-sm text-red-500">{linkError}</p>}

                <button
                  onClick={handleGenerateLink}
                  disabled={linkLoading || linkPin.length < 4}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {linkLoading ? 'Generating…' : generatedUrl ? 'Regenerate Link' : 'Generate Link'}
                </button>

                {linkTechnician.hasAttendanceToken && (
                  <button
                    onClick={handleRevokeLink}
                    disabled={revokeLoading}
                    className="w-full py-2.5 bg-red-100 hover:bg-red-200 dark:bg-red-900/20 dark:hover:bg-red-900/40 text-red-700 dark:text-red-400 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    {revokeLoading ? 'Revoking…' : 'Revoke Link'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {showDeleteModal && (
          <div
            className="fixed inset-0 bg-black/80 flex items-center justify-center z-50"
            onClick={() => setShowDeleteModal(null)}
          >
            <div
              className={`p-6 rounded-2xl max-w-md mx-4 my-4 max-h-[95vh] overflow-y-auto ${
                isDarkMode ? "bg-[#111]" : "bg-white"
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center space-x-3 mb-4">
                <AlertTriangle className="h-6 w-6 text-red-500" />
                <h3
                  className={`text-lg font-semibold ${
                    isDarkMode ? "text-white" : "text-gray-900"
                  }`}
                >
                  Delete Technician
                </h3>
              </div>

              <p
                className={`mb-6 ${
                  isDarkMode ? "text-gray-300" : "text-gray-600"
                }`}
              >
                Are you sure you want to delete{" "}
                <strong>{showDeleteModal.name}</strong>? This action cannot be
                undone.
              </p>

              <div className="flex space-x-3">
                <button
                  onClick={() => setShowDeleteModal(null)}
                  className={`flex-1 px-4 py-2 rounded-lg border ${
                    isDarkMode
                      ? "border-blue-600/30 text-blue-400 hover:bg-blue-600/10"
                      : "border-gray-300 text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  Cancel
                </button>
                <button
                  onClick={() => deleteUser(showDeleteModal._id)}
                  disabled={actionLoading === showDeleteModal._id}
                  className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
                >
                  {actionLoading === showDeleteModal._id
                    ? "Deleting..."
                    : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default TechnicianManagement;


