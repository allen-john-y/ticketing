// src/OnboardingForm.js
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom'; // ✅ ADDED
import { useMsal } from '@azure/msal-react';
import axios from 'axios';

const BACKEND = process.env.REACT_APP_BACKEND_URL;
const COMPANY_DOMAIN = process.env.REACT_APP_COMPANY_DOMAIN || 'sandeza-inc.com';

function OnboardingForm() {
  const navigate = useNavigate(); // ✅ ADDED
  const { instance, accounts } = useMsal();
  const currentUser = accounts[0] || {};
  const currentUserName = currentUser.name || currentUser.username || 'User';

  const [formData, setFormData] = useState({
    employeeId: '',
    firstName: '',
    lastName: '',
    emailPrefix: '',
    jobTitle: '',
    department: '',
    employeeType: '',
    gender: '',
    laptopAssetType: '',
    workLocation: 'remote',
    officeLocation: '',
    otherEmail: '',
    phoneNumber: '',
    contactInfo: { street: '', city: '', state: '' },
    reportingTo: { id: '', name: '', email: '' },
    creationType: 'Through Support Portal',
  });

  const [departments, setDepartments] = useState([]);
  const [employeeTypes, setEmployeeTypes] = useState([]);
  const [loadingEmployeeTypes, setLoadingEmployeeTypes] = useState(false);
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [basicLaptopGroup, setBasicLaptopGroup] = useState(null);
  const [premiumLaptopGroup, setPremiumLaptopGroup] = useState(null);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [licenses, setLicenses] = useState([]);
  const [loadingLicenses, setLoadingLicenses] = useState(false);

  const [reportingToSearchQuery, setReportingToSearchQuery] = useState('');
  const [reportingToResults, setReportingToResults] = useState([]);
  const [searchingReportingTo, setSearchingReportingTo] = useState(false);
  const [showReportingToDropdown, setShowReportingToDropdown] = useState(false);
  const reportingToDropdownRef = useRef(null);
  const reportingToInputRef = useRef(null);

  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState({ open: false, message: '', type: 'success' });
  const [nextRequestNumber, setNextRequestNumber] = useState('HRQ-0001');
  const [verificationStatus, setVerificationStatus] = useState('idle');
  const verificationAttemptRef = useRef(0);
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [submissionConfirmation, setSubmissionConfirmation] = useState(null);

  useEffect(() => {
    fetchNextRequestNumber();
  }, []);

  const fetchNextRequestNumber = async () => {
    try {
      const res = await axios.get(`${BACKEND}/api/onboarding`);
      const allRequests = res.data || [];
      let maxNumber = 0;
      allRequests.forEach(req => {
        if (req.requestNumber) {
          const num = parseInt(req.requestNumber.replace('HRQ-', '').replace('REQ-', ''));
          if (!isNaN(num) && num > maxNumber) {
            maxNumber = num;
          }
        }
      });
      setNextRequestNumber(`HRQ-${String(maxNumber + 1).padStart(4, '0')}`);
    } catch (err) {
      console.error('Failed to fetch next number:', err);
      setNextRequestNumber(`HRQ-${Date.now().toString().slice(-4)}`);
    }
  };

  useEffect(() => {
    const handler = (e) => {
      if (reportingToDropdownRef.current && !reportingToDropdownRef.current.contains(e.target) &&
          reportingToInputRef.current && !reportingToInputRef.current.contains(e.target)) {
        setShowReportingToDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    fetchDepartments();
    fetchEmployeeTypes();
    fetchOnboardingSettings();
    fetchLicenses();
  }, []);

  const fetchDepartments = async () => {
    try {
      const res = await axios.get(`${BACKEND}/api/departments`);
      const data = Array.isArray(res.data) ? res.data : [];
      const departmentNames = data
        .map((dept) => (typeof dept === 'string' ? dept : dept?.name))
        .filter(Boolean);
      setDepartments(departmentNames);
    } catch (err) {
      console.error('Failed to fetch departments:', err);
      setDepartments([]);
    }
  };

  const fetchEmployeeTypes = async () => {
    setLoadingEmployeeTypes(true);
    try {
      // Backed by the EmployeeType mongoose model — GET /api/employee-types
      // should return documents shaped like { _id, name, description }
      const res = await axios.get(`${BACKEND}/api/employee-types`);
      const data = Array.isArray(res.data) ? res.data : [];
      const typeNames = data
        .map((type) => (typeof type === 'string' ? type : type?.name))
        .filter(Boolean);
      setEmployeeTypes(typeNames);
    } catch (err) {
      console.error('Failed to fetch employee types:', err);
      setEmployeeTypes([]);
    } finally {
      setLoadingEmployeeTypes(false);
    }
  };

  const fetchOnboardingSettings = async () => {
    setLoadingSettings(true);
    try {
      const res = await axios.get(`${BACKEND}/api/onboarding/settings`);
      if (res.data && res.data.selectedGroups) {
        setSelectedGroups(res.data.selectedGroups);
        console.log('✅ Loaded groups from settings:', res.data.selectedGroups);
      }
      setBasicLaptopGroup(res.data?.basicLaptopGroup || null);
      setPremiumLaptopGroup(res.data?.premiumLaptopGroup || null);
    } catch (err) {
      console.error('Failed to fetch onboarding settings:', err);
    } finally {
      setLoadingSettings(false);
    }
  };

  const fetchLicenses = async () => {
    setLoadingLicenses(true);
    try {
      const res = await axios.get(`${BACKEND}/api/licenses`);
      setLicenses(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to fetch license availability:', err);
      setLicenses([]);
    } finally {
      setLoadingLicenses(false);
    }
  };

  const showToast = (message, type = 'success') => {
    setToast({ open: true, message, type });
    setTimeout(() => setToast(p => ({ ...p, open: false })), 3000);
  };

  const handleBackToCatalog = () => {
    navigate('/hr-request');
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;

    if (name === 'firstName' || name === 'lastName' || name === 'emailPrefix') {
      verificationAttemptRef.current += 1;
      setVerificationStatus('idle');
    }

    setFormData(prev => {
      const updated = { ...prev, [name]: value };
      if ((name === 'firstName' || name === 'lastName') && updated.firstName && updated.lastName) {
        const firstName = updated.firstName.charAt(0).toUpperCase() + updated.firstName.slice(1).toLowerCase();
        const lastNameInitial = updated.lastName.charAt(0).toUpperCase();
        updated.emailPrefix = firstName + lastNameInitial;
      }
      return updated;
    });
  };

  const handleContactInfoChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      contactInfo: {
        ...prev.contactInfo,
        [name]: value
      }
    }));
  };

  const searchReportingTo = async (query) => {
    if (!query || query.trim().length < 2) {
      setReportingToResults([]);
      setShowReportingToDropdown(false);
      setSearchingReportingTo(false);
      return;
    }
    setSearchingReportingTo(true);
    setShowReportingToDropdown(true);
    try {
      const token = await instance.acquireTokenSilent({ 
        scopes: ['User.Read.All'], 
        account: accounts[0] 
      });
      const q = query.trim().replace(/'/g, "''");
      const filter = `startswith(mail,'${q}') or startswith(displayName,'${q}') or startswith(userPrincipalName,'${q}')`;
      const res = await fetch(
        `https://graph.microsoft.com/v1.0/users?$filter=${encodeURIComponent(filter)}&$select=id,displayName,mail,userPrincipalName&$top=5`,
        { headers: { Authorization: `Bearer ${token.accessToken}` } }
      );
      const data = await res.json();
      setReportingToResults((data.value || []).map(u => ({
        id: u.id,
        displayName: u.displayName || u.mail || '(no name)',
        mail: u.mail || u.userPrincipalName || '',
      })));
    } catch (err) {
      console.error('Error searching users:', err);
      setReportingToResults([]);
    } finally {
      setSearchingReportingTo(false);
    }
  };

  const handleReportingToSearch = (value) => {
    setReportingToSearchQuery(value);
    searchReportingTo(value);
  };

  const selectReportingTo = (user) => {
    setFormData(prev => ({
      ...prev,
      reportingTo: { id: user.id, name: user.displayName, email: user.mail }
    }));
    setReportingToSearchQuery('');
    setReportingToResults([]);
    setShowReportingToDropdown(false);
  };

  const handleVerifyUser = async () => {
    if (!formData.emailPrefix) {
      showToast('Please enter email prefix first', 'error');
      return;
    }

    const verificationAttempt = ++verificationAttemptRef.current;
    const email = `${formData.emailPrefix}@${COMPANY_DOMAIN}`;
    setVerificationStatus('verifying');
    
    try {
      const token = await instance.acquireTokenSilent({ 
        scopes: ['User.Read.All'], 
        account: accounts[0] 
      });
      
      const res = await axios.get(
        `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(email)}`,
        { 
          headers: { 
            Authorization: `Bearer ${token.accessToken}`,
            'ConsistencyLevel': 'eventual'
          } 
        }
      );
      
      if (res.data) {
        if (verificationAttempt !== verificationAttemptRef.current) return;
        setVerificationStatus('exists');
        showToast(`❌ ${email} already exists in Azure AD`, 'error');
        setTimeout(() => {
          if (verificationAttempt === verificationAttemptRef.current) setVerificationStatus('idle');
        }, 3000);
      }
    } catch (err) {
      if (verificationAttempt !== verificationAttemptRef.current) return;
      if (err.response?.status === 404) {
        setVerificationStatus('available');
        showToast(`✅ ${email} is available`, 'success');
      } else {
        console.error('Verification error:', err.response?.data || err.message);
        setVerificationStatus('error');
        const errorMsg = err.response?.data?.error?.message || err.message || 'Unknown error';
        showToast(`❌ Error: ${errorMsg}`, 'error');
        setTimeout(() => {
          if (verificationAttempt === verificationAttemptRef.current) setVerificationStatus('idle');
        }, 4000);
      }
    }
  };

  const getVerifyStatusText = () => {
    if (verificationStatus === 'idle') return `Click "Check" to verify email (@${COMPANY_DOMAIN})`;
    if (verificationStatus === 'verifying') return '⏳ Checking availability...';
    if (verificationStatus === 'available') return `✅ ${formData.emailPrefix}@${COMPANY_DOMAIN} is available!`;
    if (verificationStatus === 'exists') return `❌ ${formData.emailPrefix}@${COMPANY_DOMAIN} already exists`;
    if (verificationStatus === 'error') return '❌ Error checking availability';
    return '';
  };

  const getVerifyStatusStyle = () => {
    if (verificationStatus === 'available') return 'onb-verify-ok';
    if (verificationStatus === 'exists' || verificationStatus === 'error') return 'onb-verify-err';
    if (verificationStatus === 'verifying') return 'onb-verify-info';
    return 'onb-verify-idle';
  };

  const getVerifyButtonText = () => {
    if (verificationStatus === 'verifying') return 'Checking...';
    if (verificationStatus === 'available') return '✅ Verified';
    return 'Check';
  };

  const getVerifyButtonStyle = () => {
    if (verificationStatus === 'available') {
      return {
        background: '#10b981',
        color: 'white',
      };
    }
    if (verificationStatus === 'verifying') {
      return {
        opacity: '0.6',
        cursor: 'not-allowed',
      };
    }
    return {};
  };

  const getRequiredFieldClass = (value) =>
    showValidationErrors && !value.trim() ? ' onb-field-missing' : '';

  const getSelectedLaptopLicenseInfo = () => {
    if (!formData.laptopAssetType) return [];

    const selectedGroup =
      formData.laptopAssetType === 'Sandeza Laptop'
        ? premiumLaptopGroup
        : basicLaptopGroup;

    if (!selectedGroup?.id) return [];

    return licenses.filter(license =>
      license.groupId &&
      license.groupId.toLowerCase() === selectedGroup.id.toLowerCase()
    );
  };

  const handleSubmit = async () => {
    setShowValidationErrors(true);

    const requiredValues = [
      formData.employeeId,
      formData.firstName,
      formData.lastName,
      formData.emailPrefix,
      formData.jobTitle,
      formData.department,
      formData.employeeType,
      formData.gender,
      formData.laptopAssetType,
      formData.otherEmail,
      formData.phoneNumber,
      formData.contactInfo.street,
      formData.contactInfo.city,
      formData.contactInfo.state,
      formData.reportingTo.id,
    ];
    if (requiredValues.some(value => !value.trim())) {
      showToast('Please fill in all required fields', 'error');
      return;
    }

    if (formData.workLocation === 'office' && !formData.officeLocation.trim()) {
      showToast('Please enter the office location', 'error');
      return;
    }

    if (verificationStatus !== 'available') {
      showToast('Please verify the email prefix first', 'error');
      return;
    }

    const laptopGroupId =
      formData.laptopAssetType === 'Sandeza Laptop'
        ? premiumLaptopGroup?.id
        : basicLaptopGroup?.id;
    if (selectedGroups.length === 0 && !laptopGroupId) {
      showToast('No groups configured in onboarding settings. Please contact admin.', 'error');
      return;
    }

    const selectedLicenseInfo = getSelectedLaptopLicenseInfo();
    if (selectedLicenseInfo.length > 0 && selectedLicenseInfo.every(license => license.available <= 0)) {
      showToast('No licenses are available for the selected laptop type', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const tempPassword = generatePassword();
      const laptopGroupId =
        formData.laptopAssetType === 'Sandeza Laptop'
          ? premiumLaptopGroup?.id
          : basicLaptopGroup?.id;
      const finalGroupIds = [...new Set([
        ...selectedGroups,
        ...(laptopGroupId ? [laptopGroupId] : []),
      ])];
      
      const payload = {
        ...formData,
        selectedGroups: finalGroupIds,
        initialPassword: tempPassword,
        createdBy: currentUser.localAccountId || '',
        createdByName: currentUser.name || '',
        createdByEmail: currentUser.username || '',
        status: 'pending_approval',
        timestamp: new Date().toISOString(),
      };
      const res = await axios.post(`${BACKEND}/api/onboarding/submit`, payload);
      setSubmissionConfirmation({
        requestNumber: res.data?.requestNumber,
        requestId: res.data?.requestId || res.data?._id,
      });
      
    } catch (err) {
      const errorMsg = err?.response?.data?.message || 'Failed to submit request';
      showToast(errorMsg, 'error');
      console.error('Submit error:', err?.response?.data || err.message);
      setSubmitting(false); // Only reset submitting on error
    }
    // Keep the submitted state until the user continues from the confirmation modal.
  };

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    const values = new Uint32Array(8);
    window.crypto.getRandomValues(values);
    return Array.from(values, value => chars[value % chars.length]).join('');
  };

  const resetForm = () => {
    setFormData({
      employeeId: '',
      firstName: '',
      lastName: '',
      emailPrefix: '',
      jobTitle: '',
      department: '',
      employeeType: '',
      gender: '',
      laptopAssetType: '',
      workLocation: 'remote',
      officeLocation: '',
      otherEmail: '',
      phoneNumber: '',
      contactInfo: { street: '', city: '', state: '' },
      reportingTo: { id: '', name: '', email: '' },
      creationType: 'Through Support Portal',
    });
    setVerificationStatus('idle');
    setShowValidationErrors(false);
    setReportingToSearchQuery('');
    setReportingToResults([]);
  };

  const sharedCSS = `
    @import url('https://fonts.googleapis.com/css2?family=Sora:wght@400;500;600;700;800&family=Lato:wght@300;400;700&display=swap');

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :root {
      --navy:   #002060;
      --navy2:  #003090;
      --orange: #e98404;
      --orange2:#f5a623;
      --white:  #ffffff;
      --bg:     #f5f7fa;
      --border: #e2e8f0;
      --text:   #0f172a;
      --muted:  #64748b;
      --light:  #f8fafc;
      --green:  #10b981;
      --red:    #ef4444;
    }

    @keyframes fadeUp {
      from { opacity: 0; transform: translateY(18px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    @keyframes slideIn {
      from { transform: translateX(100%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }

    .onb-page {
      min-height: 100vh;
      width: 100%;
      background: var(--bg);
      font-family: 'Lato', sans-serif;
      color: var(--text);
    }

    .onb-content {
      max-width: 1320px;
      margin: 0 auto;
      padding: 0;
    }

    .onb-form-container {
      animation: fadeUp 0.4s ease both;
    }

    .onb-back-btn {
      background: none;
      border: none;
      font-size: 14px;
      font-weight: 600;
      color: var(--navy);
      cursor: pointer;
      padding: 0;
      margin: 24px 0 18px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: 'Sora', sans-serif;
    }
    .onb-back-btn:hover {
      color: var(--orange);
    }

    .onb-form-card {
      background: var(--white);
      border: 1.5px solid var(--border);
      border-radius: 24px;
      overflow: hidden;
    }

    .onb-form-header {
      padding: 32px 36px;
      border-bottom: 1.5px solid var(--border);
      background: var(--light);
    }
    .onb-request-number {
      font-family: 'Sora', sans-serif;
      font-size: 28px; font-weight: 800;
      color: var(--navy); letter-spacing: -0.02em;
    }
    .onb-new-badge {
      padding: 5px 14px; border-radius: 30px;
      font-size: 11px; font-weight: 700; letter-spacing: 0.05em;
      background: var(--orange); color: white;
      margin-left: 16px;
    }
    .onb-form-title {
      font-size: 16px; font-weight: 500;
      color: var(--muted); margin-top: 8px;
    }

    .onb-service-banner {
      padding: 20px 36px;
      background: rgba(0,32,96,0.03);
      border-bottom: 1.5px solid var(--border);
      display: flex; align-items: center; gap: 16px;
    }
    .onb-service-icon {
      width: 52px; height: 52px; border-radius: 14px;
      display: flex; align-items: center; justify-content: center;
      font-size: 28px;
      background: rgba(233,132,4,0.15);
    }
    .onb-service-name {
      font-family: 'Sora', sans-serif;
      font-size: 18px; font-weight: 700;
      color: var(--navy);
    }
    .onb-service-type {
      font-size: 11px; font-weight: 700; letter-spacing: 0.05em;
      padding: 4px 12px; border-radius: 30px;
      margin-top: 6px; display: inline-block;
      background: rgba(233,132,4,0.15);
      color: var(--orange);
    }

    .onb-form-body {
      padding: 36px;
      max-width: 900px;
    }

    .onb-form-group {
      margin-bottom: 28px;
    }
    .onb-form-label {
      display: block;
      font-family: 'Sora', sans-serif;
      font-size: 13px; font-weight: 700;
      color: var(--navy);
      margin-bottom: 8px;
      letter-spacing: 0.02em;
    }
    .onb-form-label .required {
      color: var(--red);
      margin-left: 4px;
    }

    .onb-form-input,
    .onb-form-select,
    .onb-form-textarea {
      width: 100%;
      padding: 14px 18px;
      border: 1.5px solid var(--border);
      border-radius: 14px;
      font-size: 14px;
      background: var(--white);
      color: var(--text);
      font-family: 'Lato', sans-serif;
      transition: all 0.2s;
    }
    .onb-form-input:focus,
    .onb-form-select:focus,
    .onb-form-textarea:focus {
      outline: none;
      border-color: var(--navy);
      box-shadow: 0 0 0 4px rgba(0,32,96,0.08);
    }
    .onb-field-missing {
      border-color: var(--red) !important;
      background: rgba(239,68,68,0.04);
      box-shadow: 0 0 0 3px rgba(239,68,68,0.12);
    }
    .onb-form-textarea {
      resize: vertical;
      min-height: 100px;
    }

    .onb-form-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }

    .onb-form-row-3 {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 24px;
    }

    .onb-verify-btn {
      padding: 14px 24px;
      background: var(--navy);
      color: white;
      border: none;
      border-radius: 14px;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      font-family: 'Sora', sans-serif;
      white-space: nowrap;
      transition: all 0.2s;
      min-width: 120px;
    }
    .onb-verify-btn:hover:not(:disabled) {
      background: var(--navy2);
    }
    .onb-verify-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .onb-verify-btn.verified {
      background: var(--green);
    }
    .onb-verify-btn.verified:hover {
      background: #059669;
    }

    .onb-verify-status {
      font-size: 13px; padding: 12px 16px; border-radius: 12px;
      margin-top: 12px;
    }
    .onb-verify-idle { background: var(--bg); color: var(--muted); border: 1.5px solid var(--border); }
    .onb-verify-info { background: rgba(0,32,96,0.05); color: var(--navy); border: 1.5px solid var(--navy); }
    .onb-verify-ok { background: rgba(16,185,129,0.08); color: #065f46; border: 1.5px solid var(--green); }
    .onb-verify-err { background: rgba(239,68,68,0.08); color: #991b1b; border: 1.5px solid var(--red); }

    .onb-radio-group {
      display: flex; gap: 24px;
      margin-top: 8px;
      flex-wrap: wrap;
    }
    .onb-radio-label {
      display: flex; align-items: center; gap: 10px;
      font-size: 15px; color: var(--text); cursor: pointer;
    }
    .onb-radio {
      accent-color: var(--navy);
      width: 18px; height: 18px; cursor: pointer;
    }

    .onb-user-dropdown {
      position: absolute; top: 100%; left: 0; right: 0;
      background: var(--white);
      border: 1.5px solid var(--border);
      border-radius: 14px;
      margin-top: 8px;
      max-height: 280px; overflow-y: auto;
      z-index: 1000;
      box-shadow: 0 8px 24px rgba(0,32,96,0.12);
    }
    .onb-dd-item {
      display: flex; align-items: center; gap: 14px;
      padding: 14px 18px; cursor: pointer;
      border-bottom: 1.5px solid var(--border);
      transition: background 0.15s;
    }
    .onb-dd-item:hover { background: var(--bg); }
    .onb-dd-avatar {
      width: 40px; height: 40px; border-radius: 12px;
      background: var(--navy); color: white;
      display: flex; align-items: center; justify-content: center;
      font-size: 15px; font-weight: 700;
      flex-shrink: 0;
    }
    .onb-dd-name {
      font-size: 15px; font-weight: 600; color: var(--text);
    }
    .onb-dd-email {
      font-size: 12px; color: var(--muted); margin-top: 2px;
    }

    .onb-selected-user {
      margin-top: 12px; padding: 14px 18px;
      background: rgba(16,185,129,0.04);
      border: 1.5px solid var(--green);
      border-radius: 14px;
    }
    .onb-selected-label {
      font-size: 12px; color: #065f46; margin-bottom: 4px;
      font-weight: 700;
    }

    .onb-form-footer {
      display: flex; justify-content: flex-end; gap: 16px;
      padding: 28px 36px;
      border-top: 1.5px solid var(--border);
      background: var(--light);
    }

    .onb-btn-cancel {
      padding: 16px 28px;
      background: var(--white);
      border: 1.5px solid var(--border);
      border-radius: 14px;
      font-size: 15px; font-weight: 600;
      color: var(--muted); cursor: pointer;
      transition: all 0.2s;
      font-family: 'Sora', sans-serif;
    }
    .onb-btn-cancel:hover {
      border-color: var(--navy);
      color: var(--navy);
    }

    .onb-btn-submit {
      padding: 16px 36px;
      background: var(--navy);
      border: none;
      border-radius: 14px;
      font-size: 15px; font-weight: 700;
      color: white; cursor: pointer;
      transition: all 0.3s;
      font-family: 'Sora', sans-serif;
      box-shadow: 0 4px 12px rgba(0,32,96,0.2);
    }
    .onb-btn-submit:hover:not(:disabled) {
      background: var(--navy2);
      transform: translateY(-2px);
      box-shadow: 0 8px 20px rgba(0,32,96,0.25);
    }
    .onb-btn-submit:disabled {
      opacity: 0.5;
      cursor: not-allowed;
      transform: none;
    }

    .onb-toast {
      position: fixed; bottom: 32px; right: 32px; z-index: 10000;
      padding: 16px 28px; border-radius: 14px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.15);
      font-size: 15px; font-weight: 600;
      animation: slideIn 0.3s ease;
      font-family: 'Sora', sans-serif;
    }
    .onb-toast-success {
      background: var(--green); color: white;
    }
    .onb-toast-error {
      background: var(--red); color: white;
    }

    .onb-confirm-overlay {
      position: fixed; inset: 0; z-index: 11000;
      display: flex; align-items: center; justify-content: center;
      padding: 24px;
      background: rgba(15,23,42,0.55);
      backdrop-filter: blur(4px);
      animation: fadeUp 0.2s ease-out;
    }
    .onb-confirm-modal {
      width: 100%; max-width: 460px;
      padding: 36px;
      border-radius: 20px;
      background: var(--white);
      box-shadow: 0 24px 64px rgba(15,23,42,0.24);
      text-align: center;
      font-family: 'Lato', sans-serif;
    }
    .onb-confirm-icon {
      display: flex; align-items: center; justify-content: center;
      width: 64px; height: 64px; margin: 0 auto 20px;
      border-radius: 50%;
      background: rgba(16,185,129,0.12);
      color: #059669; font-size: 32px; font-weight: 700;
    }
    .onb-confirm-title {
      color: var(--navy);
      font: 700 22px 'Sora', sans-serif;
      margin-bottom: 10px;
    }
    .onb-confirm-message {
      color: var(--muted); font-size: 15px; line-height: 1.6;
      margin-bottom: 24px;
    }
    .onb-confirm-button {
      width: 100%; padding: 14px 20px;
      border: 0; border-radius: 12px;
      background: var(--navy); color: var(--white);
      font: 700 14px 'Sora', sans-serif;
      cursor: pointer;
    }
    .onb-confirm-button:hover { background: var(--navy2); }

    @media (max-width: 768px) {
      .onb-form-row { grid-template-columns: 1fr; }
      .onb-form-row-3 { grid-template-columns: 1fr; }
      .onb-radio-group { flex-direction: column; gap: 10px; }
      .onb-form-header { padding: 24px 20px; }
      .onb-form-body { padding: 24px; }
      .onb-form-footer { padding: 20px 24px; flex-direction: column; }
      .onb-btn-cancel, .onb-btn-submit { width: 100%; justify-content: center; }
      .onb-verify-btn { width: 100%; }
    }
  `;

  const isSubmitDisabled = submitting || loadingSettings || loadingEmployeeTypes;

  return (
    <div className="onb-page">
      <style>{sharedCSS}</style>

      <div className="onb-content onb-form-container">
        <button className="onb-back-btn" onClick={handleBackToCatalog}>
          ← Back to Catalog
        </button>

        <div className="onb-form-card">
          {/* Form Header */}
          <div className="onb-form-header">
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
              <span className="onb-request-number">{nextRequestNumber}</span>
              <span className="onb-new-badge">NEW ONBOARDING</span>
            </div>
            <div className="onb-form-title">Requested by {currentUserName}</div>
          </div>

          {/* Service Banner */}
          <div className="onb-service-banner">
            <div className="onb-service-icon">👤</div>
            <div>
              <div className="onb-service-name">New Employee Onboarding</div>
              <span className="onb-service-type">ONBOARDING</span>
            </div>
          </div>

          {/* Form Body - Single Column */}
          <div className="onb-form-body">
            {/* Employee ID & Name */}
            <div className="onb-form-row">
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Employee ID <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.employeeId)}`}
                  name="employeeId"
                  value={formData.employeeId}
                  onChange={handleInputChange}
                  placeholder="e.g., EMP-001"
                />
              </div>
              <div className="onb-form-group">
                <label className="onb-form-label">
                  First Name <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.firstName)}`}
                  name="firstName"
                  value={formData.firstName}
                  onChange={handleInputChange}
                  placeholder="e.g., John"
                />
              </div>
            </div>

            {/* Last Name & Email Prefix */}
            <div className="onb-form-row">
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Last Name <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.lastName)}`}
                  name="lastName"
                  value={formData.lastName}
                  onChange={handleInputChange}
                  placeholder="e.g., Doe"
                />
              </div>
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Email Prefix <span className="required">*</span>
                </label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input
                    className={`onb-form-input${getRequiredFieldClass(formData.emailPrefix)}`}
                    name="emailPrefix"
                    value={formData.emailPrefix}
                    onChange={handleInputChange}
                    placeholder="JohnD"
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className={`onb-verify-btn ${verificationStatus === 'available' ? 'verified' : ''}`}
                    onClick={handleVerifyUser}
                    disabled={verificationStatus === 'verifying' || !formData.emailPrefix || verificationStatus === 'available'}
                    style={getVerifyButtonStyle()}
                  >
                    {getVerifyButtonText()}
                  </button>
                </div>
                <div className={`onb-verify-status ${getVerifyStatusStyle()}`}>
                  {getVerifyStatusText()}
                </div>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
                  @{COMPANY_DOMAIN} (Auto-suggested as FirstName + LastNameInitial)
                </div>
              </div>
            </div>

            {/* Job Title & Department */}
            <div className="onb-form-row">
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Job Title <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.jobTitle)}`}
                  name="jobTitle"
                  value={formData.jobTitle}
                  onChange={handleInputChange}
                  placeholder="e.g., Software Engineer"
                />
              </div>
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Department <span className="required">*</span>
                </label>
                <select
                  className={`onb-form-select${getRequiredFieldClass(formData.department)}`}
                  name="department"
                  value={formData.department}
                  onChange={handleInputChange}
                >
                  <option value="">Select Department</option>
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Employee Type */}
            <div className="onb-form-row">
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Employee Type <span className="required">*</span>
                </label>
                <select
                  className={`onb-form-select${getRequiredFieldClass(formData.employeeType)}`}
                  name="employeeType"
                  value={formData.employeeType}
                  onChange={handleInputChange}
                  disabled={loadingEmployeeTypes}
                >
                  <option value="">
                    {loadingEmployeeTypes ? 'Loading employee types...' : 'Select Employee Type'}
                  </option>
                  {employeeTypes.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </div>
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Laptop / Asset <span className="required">*</span>
                </label>
                <select
                  className={`onb-form-select${getRequiredFieldClass(formData.laptopAssetType)}`}
                  name="laptopAssetType"
                  value={formData.laptopAssetType}
                  onChange={handleInputChange}
                >
                  <option value="">Select Laptop / Asset</option>
                  <option value="Sandeza Laptop">Sandeza Laptop</option>
                  <option value="Client-Side Laptop">Client-Side Laptop</option>
                  <option value="Own Laptop">Own Laptop</option>
                </select>
                {formData.laptopAssetType && (
                  <div style={{ marginTop: '8px' }}>
                    {loadingLicenses ? (
                      <div style={{ fontSize: '12px', color: '#64748b' }}>Checking license availability...</div>
                    ) : (
                      (() => {
                        const selectedLicenseInfo = getSelectedLaptopLicenseInfo();
                        if (selectedLicenseInfo.length === 0) {
                          return (
                            <div style={{ fontSize: '12px', color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '8px 10px' }}>
                              No license is mapped to the configured {formData.laptopAssetType === 'Sandeza Laptop' ? 'Premium' : 'Basic'} laptop group.
                            </div>
                          );
                        }
                        return selectedLicenseInfo.map(license => (
                          <div
                            key={license.skuId}
                            style={{
                              fontSize: '12px',
                              color: license.available > 0 ? '#047857' : '#b91c1c',
                              background: license.available > 0 ? '#ecfdf5' : '#fef2f2',
                              border: `1px solid ${license.available > 0 ? '#a7f3d0' : '#fecaca'}`,
                              borderRadius: '8px',
                              padding: '8px 10px',
                              marginBottom: '6px',
                            }}
                          >
                            <strong>{license.displayName}</strong>: {license.available} of {license.total} licenses available
                          </div>
                        ));
                      })()
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Gender & Work Location */}
            <div className="onb-form-row">
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Gender <span className="required">*</span>
                </label>
                <select
                  className={`onb-form-select${getRequiredFieldClass(formData.gender)}`}
                  name="gender"
                  value={formData.gender}
                  onChange={handleInputChange}
                >
                  <option value="">Select Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Work Location <span className="required">*</span>
                </label>
                <div className="onb-radio-group">
                  <label className="onb-radio-label">
                    <input
                      type="radio"
                      className="onb-radio"
                      name="workLocation"
                      value="remote"
                      checked={formData.workLocation === 'remote'}
                      onChange={handleInputChange}
                    />
                    Remote
                  </label>
                  <label className="onb-radio-label">
                    <input
                      type="radio"
                      className="onb-radio"
                      name="workLocation"
                      value="hybrid"
                      checked={formData.workLocation === 'hybrid'}
                      onChange={handleInputChange}
                    />
                    Hybrid
                  </label>
                  <label className="onb-radio-label">
                    <input
                      type="radio"
                      className="onb-radio"
                      name="workLocation"
                      value="office"
                      checked={formData.workLocation === 'office'}
                      onChange={handleInputChange}
                    />
                    Office
                  </label>
                </div>
              </div>
            </div>

            {/* Office Location */}
            <div className="onb-form-row">
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Office Location {formData.workLocation === 'office' && <span className="required">*</span>}
                </label>
                <input
                  className={`onb-form-input${formData.workLocation === 'office' ? getRequiredFieldClass(formData.officeLocation) : ''}`}
                  name="officeLocation"
                  value={formData.officeLocation}
                  onChange={handleInputChange}
                  placeholder="e.g., Chennai - Guindy Campus"
                />
              </div>
            </div>

            {/* Other Email & Phone */}
            <div className="onb-form-row">
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Other Email (Personal) <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.otherEmail)}`}
                  type="email"
                  name="otherEmail"
                  value={formData.otherEmail}
                  onChange={handleInputChange}
                />
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '6px' }}>
                  This email will receive the welcome notification
                </div>
              </div>
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Phone Number <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.phoneNumber)}`}
                  name="phoneNumber"
                  value={formData.phoneNumber}
                  onChange={handleInputChange}
                  placeholder="e.g., +1 234 567 8900"
                />
              </div>
            </div>

            {/* Contact Info: Street, City, State */}
            <div className="onb-form-row-3">
              <div className="onb-form-group">
                <label className="onb-form-label">
                  Street <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.contactInfo.street)}`}
                  name="street"
                  value={formData.contactInfo.street}
                  onChange={handleContactInfoChange}
                  placeholder="e.g., 221B Baker Street"
                />
              </div>
              <div className="onb-form-group">
                <label className="onb-form-label">
                  City <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.contactInfo.city)}`}
                  name="city"
                  value={formData.contactInfo.city}
                  onChange={handleContactInfoChange}
                  placeholder="e.g., Chennai"
                />
              </div>
              <div className="onb-form-group">
                <label className="onb-form-label">
                  State <span className="required">*</span>
                </label>
                <input
                  className={`onb-form-input${getRequiredFieldClass(formData.contactInfo.state)}`}
                  name="state"
                  value={formData.contactInfo.state}
                  onChange={handleContactInfoChange}
                  placeholder="e.g., Tamil Nadu"
                />
              </div>
            </div>

            {/* Creation Type - fixed, read-only */}
            <div className="onb-form-row">
              <div className="onb-form-group">
                <label className="onb-form-label">Creation Type</label>
                <input
                  className="onb-form-input"
                  name="creationType"
                  value={formData.creationType}
                  readOnly
                  disabled
                  style={{ background: '#f8fafc', color: '#64748b', cursor: 'not-allowed' }}
                />
              </div>
            </div>

            {/* Reporting To - Search from Azure AD */}
            <div className="onb-form-group">
              <label className="onb-form-label">
                Reporting To <span className="required">*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  ref={reportingToInputRef}
                  className={`onb-form-input${getRequiredFieldClass(formData.reportingTo.id)}`}
                  placeholder="Search by name or email..."
                  value={formData.reportingTo.name ? `${formData.reportingTo.name} (${formData.reportingTo.email})` : reportingToSearchQuery}
                  onChange={e => {
                    if (formData.reportingTo.name) {
                      setFormData(prev => ({ ...prev, reportingTo: { id: '', name: '', email: '' } }));
                    }
                    handleReportingToSearch(e.target.value);
                  }}
                  onFocus={() => reportingToSearchQuery.length >= 2 && setShowReportingToDropdown(true)}
                  autoComplete="off"
                />
                {searchingReportingTo && (
                  <div style={{ fontSize: '12px', color: '#64748b', marginTop: '8px' }}>Searching...</div>
                )}
                {showReportingToDropdown && reportingToResults.length > 0 && (
                  <div ref={reportingToDropdownRef} className="onb-user-dropdown">
                    {reportingToResults.map(user => (
                      <div key={user.id} className="onb-dd-item" onClick={() => selectReportingTo(user)}>
                        <div className="onb-dd-avatar">{user.displayName.charAt(0).toUpperCase()}</div>
                        <div>
                          <div className="onb-dd-name">{user.displayName}</div>
                          <div className="onb-dd-email">{user.mail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {formData.reportingTo.name && (
                  <div className="onb-selected-user">
                    <div className="onb-selected-label">✓ Selected Manager</div>
                    <div style={{ fontWeight: '600', color: '#0f172a' }}>{formData.reportingTo.name}</div>
                    <div style={{ fontSize: '13px', color: '#64748b' }}>{formData.reportingTo.email}</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Form Footer */}
          <div className="onb-form-footer">
            <button className="onb-btn-cancel" onClick={resetForm}>
              Reset Form
            </button>
            <button
              className="onb-btn-submit"
              onClick={handleSubmit}
              disabled={isSubmitDisabled}
            >
              {submitting ? 'Submitting...' : 'Submit Onboarding Request'}
            </button>
          </div>
        </div>
      </div>

      {/* Toast */}
      {toast.open && (
        <div className={`onb-toast ${toast.type === 'success' ? 'onb-toast-success' : 'onb-toast-error'}`}>
          {toast.type === 'success' ? '✓' : '✕'} {toast.message}
        </div>
      )}
      {submissionConfirmation && (
        <div className="onb-confirm-overlay">
          <div
            className="onb-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="onb-confirm-title"
            aria-describedby="onb-confirm-message"
          >
            <div className="onb-confirm-icon" aria-hidden="true">✓</div>
            <h2 className="onb-confirm-title" id="onb-confirm-title">Request submitted!</h2>
            <p className="onb-confirm-message" id="onb-confirm-message">
              Your request has been submitted successfully
              {submissionConfirmation.requestNumber ? ` as ${submissionConfirmation.requestNumber}` : ''}.
            </p>
            <button
              className="onb-confirm-button"
              autoFocus
              onClick={() => navigate(
                submissionConfirmation.requestId
                  ? `/hr-request/${submissionConfirmation.requestId}`
                  : '/hr-request'
              )}
            >
              View request
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default OnboardingForm;