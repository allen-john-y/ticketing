import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InteractionRequiredAuthError } from '@azure/msal-browser';
import { useMsal } from '@azure/msal-react';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';
const GRAPH_SCOPES = ['User.ReadWrite.All'];
const USER_FIELDS = 'id,displayName,mail,userPrincipalName,jobTitle,department';
const MANAGER_FIELDS = 'id,displayName,mail,userPrincipalName';

function getUserAddress(user) {
  return user.mail || user.userPrincipalName || '';
}

function hasAssignedManager(user) {
  const manager = user?.manager;
  return Boolean(manager && (manager.id || manager.displayName || getUserAddress(manager)));
}

function getManagerKey(manager) {
  return manager?.id || manager?.userPrincipalName || manager?.mail || manager?.displayName || '';
}

function getManagerLabel(manager) {
  return manager?.displayName || getUserAddress(manager) || 'Unnamed manager';
}

function getUserInitials(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function AzureUserAvatar({ user, getPhotoAccessToken, onPhotoError }) {
  const avatarRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);
  const [photoUrl, setPhotoUrl] = useState('');

  useEffect(() => {
    const element = avatarRef.current;
    if (!element || !('IntersectionObserver' in window)) {
      setIsVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setIsVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible || !user?.id) return undefined;

    let active = true;
    let objectUrl = '';
    const fetchPhoto = async () => {
      const token = await getPhotoAccessToken();
      const response = await fetch(
        `${GRAPH_BASE}/users/${encodeURIComponent(user.id)}/photo/$value`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.status === 404) return;
      if (!response.ok) {
        throw new Error(`Microsoft Graph returned ${response.status} for this user's photo.`);
      }

      objectUrl = URL.createObjectURL(await response.blob());
      if (active) setPhotoUrl(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    };

    fetchPhoto().catch(error => {
      if (active) onPhotoError(error, user);
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [getPhotoAccessToken, isVisible, onPhotoError, user]);

  return (
    <span ref={avatarRef} className="ma-avatar" aria-hidden="true">
      {photoUrl
        ? <img src={photoUrl} alt="" onError={() => {
          setPhotoUrl('');
          onPhotoError(new Error('The Azure profile photo could not be displayed.'), user);
        }} />
        : getUserInitials(user?.displayName)}
    </span>
  );
}

function ManagerAssignments() {
  const { instance, accounts } = useMsal();
  const [users, setUsers] = useState([]);
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [managerAssignmentFilter, setManagerAssignmentFilter] = useState('all');
  const [managerNameFilter, setManagerNameFilter] = useState('');
  const [nextPage, setNextPage] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [selectedReportees, setSelectedReportees] = useState([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkProgress, setBulkProgress] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [reporteeQuery, setReporteeQuery] = useState('');
  const [reporteeResults, setReporteeResults] = useState([]);
  const [reporteeNextPage, setReporteeNextPage] = useState('');
  const [searchingReportees, setSearchingReportees] = useState(false);
  const [reporteeSearchComplete, setReporteeSearchComplete] = useState(false);
  const [reporteeError, setReporteeError] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [currentManager, setCurrentManager] = useState(null);
  const [selectedManager, setSelectedManager] = useState(null);
  const [managerQuery, setManagerQuery] = useState('');
  const [managerResults, setManagerResults] = useState([]);
  const [searchingManagers, setSearchingManagers] = useState(false);
  const [managerSearchComplete, setManagerSearchComplete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [managerError, setManagerError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [photoError, setPhotoError] = useState('');
  const managerSearchAttemptRef = useRef(0);
  const directorySearchAttemptRef = useRef(0);
  const reporteeSearchAttemptRef = useRef(0);
  const selectedReporteeIds = new Set(selectedReportees.map(user => user.id));
  const availableReporteeResults = reporteeResults.filter(user => (
    !selectedReporteeIds.has(user.id) && user.id !== selectedManager?.id
  ));
  const filterOptions = useMemo(() => {
    const hasNoDepartment = users.some(user => !user.department?.trim());
    const departments = Array.from(new Set(
      users.map(user => user.department?.trim()).filter(Boolean)
    )).sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }));
    const managers = Array.from(new Map(
      users
        .filter(hasAssignedManager)
        .map(user => {
          const value = getManagerKey(user.manager);
          return [value, { value, label: getManagerLabel(user.manager) }];
        })
        .filter(([value]) => Boolean(value))
    ).values()).sort((left, right) => left.label.localeCompare(right.label, undefined, { sensitivity: 'base' }));

    return { departments, managers, hasNoDepartment };
  }, [users]);
  const visibleUsers = useMemo(() => users.filter(user => {
    const department = user.department?.trim() || '';
    const assigned = hasAssignedManager(user);
    const assignmentMatches = managerAssignmentFilter === 'all'
      || (managerAssignmentFilter === 'assigned' && assigned)
      || (managerAssignmentFilter === 'unassigned' && !assigned);
    return (
      (!departmentFilter || (departmentFilter === '__no_department__' ? !department : department === departmentFilter))
      && assignmentMatches
      && (!managerNameFilter || (assigned && getManagerKey(user.manager) === managerNameFilter))
    );
  }), [users, departmentFilter, managerAssignmentFilter, managerNameFilter]);
  const hasActiveTableFilters = Boolean(
    departmentFilter || managerAssignmentFilter !== 'all' || managerNameFilter
  );

  const getAccessToken = useCallback(async (allowInteraction = true) => {
    const account = accounts?.[0];
    if (!account) {
      throw new Error('You must be signed in to manage reporting managers.');
    }

    try {
      const result = await instance.acquireTokenSilent({ scopes: GRAPH_SCOPES, account });
      return result.accessToken;
    } catch (error) {
      if (!(error instanceof InteractionRequiredAuthError) || !allowInteraction) throw error;
      const result = await instance.acquireTokenPopup({ scopes: GRAPH_SCOPES, account });
      return result.accessToken;
    }
  }, [accounts, instance]);

  const getPhotoAccessToken = useCallback(() => getAccessToken(false), [getAccessToken]);

  const handlePhotoError = useCallback((error, user) => {
    console.error(`Unable to load Azure profile photo for ${user.displayName || user.id}:`, error);
    setPhotoError('Some Azure profile photos could not be loaded. Sign in again or check Microsoft Graph photo permissions.');
  }, []);

  const graphRequest = useCallback(async (path, options = {}) => {
    const token = await getAccessToken();
    const url = path.startsWith('https://') ? path : `${GRAPH_BASE}${path}`;
    const headers = new Headers(options.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (options.body) headers.set('Content-Type', 'application/json');

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const details = await response.text();
      const error = new Error(
        `Microsoft Graph returned ${response.status}${details ? `: ${details}` : ''}`
      );
      error.status = response.status;
      throw error;
    }

    if (response.status === 204) return null;
    return response.json();
  }, [getAccessToken]);

  const loadUsers = useCallback(async (query, append = false, pageUrl = '', requestId) => {
    const searchAttempt = requestId ?? ++directorySearchAttemptRef.current;
    if (append) setLoadingMore(true);
    else {
      setLoadingUsers(true);
      setLoadingMore(false);
      setNextPage('');
      setUsers([]);
    }
    setUsersError('');

    try {
      let requestUrl = pageUrl;
      if (!requestUrl) {
        const params = new URLSearchParams({
          $select: `${USER_FIELDS},manager`,
          $expand: `manager($select=${MANAGER_FIELDS})`,
          $top: '50',
        });
        const value = query.trim().replace(/'/g, "''");
        if (value) {
          params.set(
            '$filter',
            `startswith(displayName,'${value}') or startswith(mail,'${value}') or startswith(userPrincipalName,'${value}')`
          );
        }
        requestUrl = `/users?${params.toString()}`;
      }

      const result = await graphRequest(requestUrl);
      if (searchAttempt !== directorySearchAttemptRef.current) return;
      setUsers(previous => append ? [...previous, ...(result.value || [])] : (result.value || []));
      setNextPage(result['@odata.nextLink'] || '');
    } catch (error) {
      if (searchAttempt === directorySearchAttemptRef.current) {
        setUsersError(error.message || 'Could not load users from Microsoft Graph.');
      }
    } finally {
      if (searchAttempt === directorySearchAttemptRef.current) {
        setLoadingUsers(false);
        setLoadingMore(false);
      }
    }
  }, [graphRequest]);

  useEffect(() => {
    const query = directoryQuery.trim();
    const searchAttempt = ++directorySearchAttemptRef.current;
    setUsers([]);
    setNextPage('');
    setUsersError('');

    if (query.length === 1) {
      setLoadingUsers(false);
      setLoadingMore(false);
      return () => {
        if (directorySearchAttemptRef.current === searchAttempt) {
          directorySearchAttemptRef.current += 1;
        }
      };
    }

    setLoadingUsers(true);
    setLoadingMore(false);
    if (!query) {
      loadUsers('', false, '', searchAttempt);
      return () => {
        if (directorySearchAttemptRef.current === searchAttempt) {
          directorySearchAttemptRef.current += 1;
        }
      };
    }

    const timer = setTimeout(() => {
      loadUsers(query, false, '', searchAttempt);
    }, 350);

    return () => {
      clearTimeout(timer);
      if (directorySearchAttemptRef.current === searchAttempt) {
        directorySearchAttemptRef.current += 1;
      }
    };
  }, [directoryQuery, loadUsers]);

  useEffect(() => {
    const query = managerQuery.trim();
    const term = query;
    const searchAttempt = ++managerSearchAttemptRef.current;

    if (term.length < 2) {
      setManagerResults([]);
      setManagerSearchComplete(false);
      setSearchingManagers(false);
      return undefined;
    }

    setManagerResults([]);
    setManagerSearchComplete(false);
    setSearchingManagers(true);
    setManagerError('');

    const timer = setTimeout(async () => {
      const params = new URLSearchParams({
        $filter: `startswith(displayName,'${term.replace(/'/g, "''")}') or startswith(mail,'${term.replace(/'/g, "''")}') or startswith(userPrincipalName,'${term.replace(/'/g, "''")}')`,
        $select: USER_FIELDS,
        $top: '10',
      });

      try {
        const result = await graphRequest(`/users?${params.toString()}`);
        if (searchAttempt === managerSearchAttemptRef.current) {
          setManagerResults(result.value || []);
          setManagerSearchComplete(true);
        }
      } catch (error) {
        if (searchAttempt === managerSearchAttemptRef.current) {
          setManagerError(error.message || 'Could not search users.');
        }
      } finally {
        if (searchAttempt === managerSearchAttemptRef.current) {
          setSearchingManagers(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      if (searchAttempt === managerSearchAttemptRef.current) {
        managerSearchAttemptRef.current += 1;
      }
    };
  }, [managerQuery, graphRequest]);

  useEffect(() => {
    const searchAttempt = ++reporteeSearchAttemptRef.current;
    const term = reporteeQuery.trim();

    if (!bulkModalOpen || term.length < 2) {
      setReporteeResults([]);
      setReporteeNextPage('');
      setReporteeSearchComplete(false);
      setSearchingReportees(false);
      setReporteeError('');
      return () => {
        if (reporteeSearchAttemptRef.current === searchAttempt) {
          reporteeSearchAttemptRef.current += 1;
        }
      };
    }

    setReporteeResults([]);
    setReporteeNextPage('');
    setReporteeSearchComplete(false);
    setSearchingReportees(true);
    setReporteeError('');

    const timer = setTimeout(async () => {
      const escapedTerm = term.replace(/'/g, "''");
      const params = new URLSearchParams({
        $filter: `startswith(displayName,'${escapedTerm}') or startswith(mail,'${escapedTerm}') or startswith(userPrincipalName,'${escapedTerm}')`,
        $select: USER_FIELDS,
        $top: '50',
      });

      try {
        const result = await graphRequest(`/users?${params.toString()}`);
        if (searchAttempt === reporteeSearchAttemptRef.current) {
          setReporteeResults(result.value || []);
          setReporteeNextPage(result['@odata.nextLink'] || '');
          setReporteeSearchComplete(true);
        }
      } catch (error) {
        if (searchAttempt === reporteeSearchAttemptRef.current) {
          setReporteeError(error.message || 'Could not search reportees.');
        }
      } finally {
        if (searchAttempt === reporteeSearchAttemptRef.current) {
          setSearchingReportees(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      if (reporteeSearchAttemptRef.current === searchAttempt) {
        reporteeSearchAttemptRef.current += 1;
      }
    };
  }, [bulkModalOpen, graphRequest, reporteeQuery]);

  const openManagerModal = (employee) => {
    setSelectedEmployee(employee);
    setCurrentManager(hasAssignedManager(employee) ? employee.manager : null);
    setSelectedManager(null);
    setManagerQuery('');
    setManagerResults([]);
    setManagerSearchComplete(false);
    setManagerError('');
    setActionMessage('');
  };

  const closeManagerModal = () => {
    if (saving) return;
    setSelectedEmployee(null);
    setCurrentManager(null);
    setSelectedManager(null);
    setManagerQuery('');
    setManagerResults([]);
    setManagerSearchComplete(false);
    setManagerError('');
    setActionMessage('');
  };

  const openBulkModal = () => {
    setBulkModalOpen(true);
    setSelectedReportees([]);
    setSelectedManager(null);
    setManagerQuery('');
    setManagerResults([]);
    setManagerSearchComplete(false);
    setManagerError('');
    setActionMessage('');
    setBulkProgress('');
    setBulkError('');
    setReporteeQuery('');
    setReporteeResults([]);
    setReporteeNextPage('');
    setReporteeSearchComplete(false);
    setReporteeError('');
  };

  const closeBulkModal = () => {
    if (bulkSaving) return;
    setBulkModalOpen(false);
    setSelectedReportees([]);
    setSelectedManager(null);
    setManagerQuery('');
    setManagerResults([]);
    setManagerSearchComplete(false);
    setManagerError('');
    setActionMessage('');
    setBulkProgress('');
    setBulkError('');
    setReporteeQuery('');
    setReporteeResults([]);
    setReporteeNextPage('');
    setReporteeSearchComplete(false);
    setReporteeError('');
  };

  const toggleReporteeSelection = (user) => {
    if (user.id === selectedManager?.id) return;
    setBulkError('');
    setActionMessage('');
    setSelectedReportees(previous => (
      previous.some(selected => selected.id === user.id)
        ? previous.filter(selected => selected.id !== user.id)
        : [...previous, user]
    ));
  };

  const loadMoreReportees = async () => {
    if (!reporteeNextPage || searchingReportees) return;
    const searchAttempt = reporteeSearchAttemptRef.current;
    setSearchingReportees(true);
    setReporteeError('');
    try {
      const result = await graphRequest(reporteeNextPage);
      if (searchAttempt !== reporteeSearchAttemptRef.current) return;
      setReporteeResults(previous => {
        const merged = new Map(previous.map(user => [user.id, user]));
        (result.value || []).forEach(user => merged.set(user.id, user));
        return [...merged.values()];
      });
      setReporteeNextPage(result['@odata.nextLink'] || '');
    } catch (error) {
      if (searchAttempt === reporteeSearchAttemptRef.current) {
        setReporteeError(error.message || 'Could not load more reportees.');
      }
    } finally {
      if (searchAttempt === reporteeSearchAttemptRef.current) {
        setSearchingReportees(false);
      }
    }
  };

  const updateEmployeeManager = (manager) => {
    setUsers(previous => previous.map(user => (
      user.id === selectedEmployee.id ? { ...user, manager } : user
    )));
    setSelectedEmployee(previous => ({ ...previous, manager }));
    setCurrentManager(manager);
  };

  const assignManager = async () => {
    if (!selectedEmployee || !selectedManager) return;
    const manager = selectedManager;
    setSaving(true);
    setManagerError('');
    setActionMessage('');
    try {
      await graphRequest(
        `/users/${encodeURIComponent(selectedEmployee.id)}/manager/$ref`,
        {
          method: 'PUT',
          body: JSON.stringify({
            '@odata.id': `${GRAPH_BASE}/users/${encodeURIComponent(manager.id)}`,
          }),
        }
      );
      updateEmployeeManager(manager);
      setSelectedManager(null);
      setManagerResults([]);
      setManagerQuery('');
      setManagerSearchComplete(false);
      setActionMessage(`Saved in Azure for ${selectedEmployee.displayName}.`);
    } catch (error) {
      setManagerError(error.message || 'Could not update the reporting manager.');
    } finally {
      setSaving(false);
    }
  };

  const assignManagerToSelectedUsers = async () => {
    if (!selectedManager || selectedReportees.length === 0 || bulkSaving) return;

    const manager = selectedManager;
    const targets = [...selectedReportees];
    const succeededIds = new Set();
    const failures = [];

    setBulkSaving(true);
    setBulkError('');
    setActionMessage('');
    try {
      for (let index = 0; index < targets.length; index += 1) {
        const employee = targets[index];
        setBulkProgress(`Assigning ${index + 1} of ${targets.length}: ${employee.displayName || getUserAddress(employee)}`);
        try {
          await graphRequest(
            `/users/${encodeURIComponent(employee.id)}/manager/$ref`,
            {
              method: 'PUT',
              body: JSON.stringify({
                '@odata.id': `${GRAPH_BASE}/users/${encodeURIComponent(manager.id)}`,
              }),
            }
          );
          succeededIds.add(employee.id);
        } catch (error) {
          failures.push({ employee, error });
        }
      }

      if (succeededIds.size > 0) {
        setUsers(previous => previous.map(user => (
          succeededIds.has(user.id) ? { ...user, manager } : user
        )));
        setSelectedReportees(previous => previous.filter(user => !succeededIds.has(user.id)));
      }

      if (failures.length > 0) {
        const details = failures
          .map(({ employee, error }) => `${employee.displayName || employee.id}: ${error.message}`)
          .join(' ');
        setBulkError(
          `Assigned ${succeededIds.size} of ${targets.length} reportees. Failed for ${failures.length}: ${details}`
        );
        setBulkProgress('');
      } else {
        setActionMessage(`Assigned ${manager.displayName} as manager for ${targets.length} reportees in Azure.`);
        setBulkError('');
        setBulkProgress('');
        setSelectedManager(null);
        setManagerQuery('');
        setManagerResults([]);
        setManagerSearchComplete(false);
      }
    } finally {
      setBulkSaving(false);
    }
  };

  const removeManager = async () => {
    if (!selectedEmployee || !currentManager) return;
    if (!window.confirm(`Remove ${currentManager.displayName} as ${selectedEmployee.displayName}'s reporting manager?`)) {
      return;
    }

    setSaving(true);
    setManagerError('');
    setActionMessage('');
    try {
      await graphRequest(
        `/users/${encodeURIComponent(selectedEmployee.id)}/manager/$ref`,
        { method: 'DELETE' }
      );
      updateEmployeeManager(null);
      setActionMessage(`Manager removed in Azure for ${selectedEmployee.displayName}.`);
    } catch (error) {
      setManagerError(error.message || 'Could not remove the reporting manager.');
    } finally {
      setSaving(false);
    }
  };

  const styles = `
    .ma-page { width: 100%; min-width: 0; box-sizing: border-box; padding: 32px 40px 56px; color: #0f172a; font-family: 'DM Sans', sans-serif; }
    .ma-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 24px; }
    .ma-header h1 { margin: 0 0 6px; color: #002060; font-size: 28px; }
    .ma-header p { margin: 0; color: #64748b; font-size: 14px; }
    .ma-header-actions { display: flex; align-items: center; gap: 12px; }
    .ma-search { display: flex; gap: 10px; margin-bottom: 16px; }
    .ma-search input, .ma-modal-search input, .ma-bulk-search input { min-width: 0; flex: 1; padding: 10px 13px; border: 1px solid #cbd5e1; border-radius: 9px; font: inherit; outline: none; }
    .ma-search input:focus, .ma-modal-search input:focus, .ma-bulk-search input:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,.12); }
    .ma-filters { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) auto; align-items: end; gap: 12px; margin-bottom: 16px; }
    .ma-filter-field { display: grid; gap: 6px; color: #475569; font-size: 12px; font-weight: 600; }
    .ma-filter-field select { width: 100%; min-width: 0; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 9px; background: white; color: #0f172a; font: inherit; }
    .ma-filter-field select:focus { border-color: #2563eb; outline: 2px solid rgba(37,99,235,.12); }
    .ma-filter-reset { height: 40px; white-space: nowrap; }
    .ma-button { border: 0; border-radius: 9px; padding: 10px 16px; background: #002060; color: white; font: inherit; font-weight: 600; cursor: pointer; }
    .ma-button:hover:not(:disabled) { background: #003090; }
    .ma-button:disabled { opacity: .55; cursor: not-allowed; }
    .ma-button-secondary { background: #f1f5f9; color: #334155; }
    .ma-button-secondary:hover:not(:disabled) { background: #e2e8f0; }
    .ma-table-wrap { width: 100%; min-width: 0; overflow: auto; container-type: inline-size; border: 1px solid #e2e8f0; border-radius: 14px; background: white; box-shadow: 0 4px 16px rgba(15,23,42,.04); }
    .ma-table { width: 100%; min-width: 0; table-layout: fixed; border-collapse: collapse; }
    .ma-table th:first-child { width: 30%; }
    .ma-table th:nth-child(2) { width: 17%; }
    .ma-table th:nth-child(3) { width: 38%; }
    .ma-table th:last-child { width: 15%; }
    .ma-table th { padding: 13px 16px; background: #f8fafc; color: #64748b; font-size: 11px; font-weight: 700; text-align: left; text-transform: uppercase; letter-spacing: .04em; }
    .ma-table td { padding: 14px 16px; border-top: 1px solid #f1f5f9; font-size: 13px; }
    .ma-table tbody tr:hover { background: #f8fbff; }
    .ma-person { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .ma-person > div { min-width: 0; }
    .ma-avatar { width: 34px; height: 34px; flex: 0 0 34px; display: grid; place-items: center; border-radius: 50%; background: #e0e7ff; color: #3730a3; font-weight: 700; }
    .ma-avatar img { width: 100%; height: 100%; display: block; border-radius: 50%; object-fit: cover; }
    .ma-person strong, .ma-person span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ma-person strong { margin-bottom: 2px; font-size: 13px; }
    .ma-person span, .ma-muted { color: #64748b; font-size: 12px; }
    .ma-person .ma-avatar { display: grid; place-items: center; color: #3730a3; font-size: 13px; }
    .ma-status { padding: 6px 10px; border-radius: 20px; background: #f1f5f9; color: #64748b; font-size: 11px; font-weight: 600; }
    .ma-status.assigned { background: #ecfdf5; color: #15803d; }
    .ma-message { margin: 12px 0; font-size: 13px; }
    .ma-error { color: #b91c1c; }
    .ma-success { color: #15803d; }
    .ma-empty { padding: 36px 20px; color: #64748b; text-align: center; font-size: 14px; }
    .ma-pagination { display: flex; align-items: center; justify-content: center; padding-top: 16px; }
    .ma-overlay { position: fixed; inset: 0; z-index: 1200; display: grid; place-items: center; padding: 20px; background: rgba(15,23,42,.55); }
    .ma-modal { width: min(620px, 100%); max-height: min(85vh, 760px); overflow: auto; border-radius: 16px; background: white; box-shadow: 0 24px 70px rgba(15,23,42,.28); }
    .ma-bulk-modal { width: min(1000px, 100%); max-height: min(90vh, 860px); }
    .ma-modal-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 22px 24px; border-bottom: 1px solid #e2e8f0; }
    .ma-modal-employee { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .ma-modal-employee > div { min-width: 0; }
    .ma-modal-header h2 { margin: 0 0 5px; color: #0f172a; font-size: 19px; }
    .ma-modal-header p { margin: 0; color: #64748b; font-size: 13px; }
    .ma-close { width: 34px; height: 34px; border: 0; border-radius: 8px; background: #f1f5f9; color: #475569; font-size: 20px; cursor: pointer; }
    .ma-modal-body { padding: 22px 24px 24px; }
    .ma-current { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc; }
    .ma-current strong { display: block; margin-bottom: 3px; font-size: 13px; }
    .ma-current span { color: #64748b; font-size: 12px; }
    .ma-modal-label { display: block; margin: 22px 0 9px; font-size: 13px; font-weight: 700; }
    .ma-modal-search { display: flex; gap: 8px; }
    .ma-manager-list { display: grid; gap: 8px; margin-top: 12px; max-height: 270px; overflow: auto; }
    .ma-manager-option { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; padding: 11px 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: white; color: #0f172a; text-align: left; cursor: pointer; }
    .ma-manager-option:hover:not(:disabled) { border-color: #93c5fd; background: #f8fbff; }
    .ma-manager-option.selected { border-color: #2563eb; background: #eff6ff; }
    .ma-manager-option:disabled { opacity: .55; cursor: not-allowed; }
    .ma-selected-manager { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 14px; padding: 14px; border: 1px solid #bfdbfe; border-radius: 10px; background: #eff6ff; }
    .ma-selected-manager .ma-person { min-width: 0; }
    .ma-selected-manager .ma-person small { display: block; overflow: hidden; color: #64748b; font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
    .ma-bulk-grid { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: 18px; }
    .ma-bulk-panel { min-width: 0; }
    .ma-bulk-panel .ma-modal-label { margin-top: 0; }
    .ma-bulk-search { display: flex; gap: 8px; margin-bottom: 10px; }
    .ma-bulk-search-clear { width: 40px; flex: 0 0 40px; border: 1px solid #cbd5e1; border-radius: 9px; background: white; color: #64748b; font-size: 20px; line-height: 1; cursor: pointer; }
    .ma-bulk-search-clear:hover:not(:disabled) { background: #f8fafc; color: #0f172a; }
    .ma-bulk-search-clear:disabled { opacity: .55; cursor: not-allowed; }
    .ma-bulk-table-wrap { height: 340px; overflow: auto; border: 1px solid #e2e8f0; border-radius: 10px; }
    .ma-bulk-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .ma-bulk-table th { position: sticky; top: 0; z-index: 1; padding: 10px; background: #f8fafc; color: #64748b; font-size: 11px; text-align: left; text-transform: uppercase; }
    .ma-bulk-table td { padding: 8px 10px; border-top: 1px solid #f1f5f9; }
    .ma-bulk-table th:first-child, .ma-bulk-table td:first-child { width: 40px; text-align: center; }
    .ma-bulk-table tr.ma-bulk-section td:first-child { width: auto; text-align: left; }
    .ma-bulk-section td { padding: 8px 10px; background: #f8fafc; color: #64748b; font-size: 11px; font-weight: 700; text-transform: uppercase; }
    .ma-bulk-table input { width: 16px; height: 16px; accent-color: #2563eb; cursor: pointer; }
    .ma-bulk-table tr.selected { background: #eff6ff; }
    .ma-bulk-table tr.disabled { opacity: .55; }
    .ma-bulk-person { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .ma-bulk-person > div { min-width: 0; }
    .ma-bulk-person strong, .ma-bulk-person span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ma-bulk-person strong { color: #0f172a; font-size: 12px; }
    .ma-bulk-person span { margin-top: 2px; color: #64748b; font-size: 11px; }
    .ma-bulk-person .ma-avatar { display: grid; place-items: center; flex: 0 0 34px; margin-top: 0; color: #3730a3; font-size: 13px; line-height: 1; text-align: center; }
    .ma-bulk-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px; }
    .ma-bulk-footer .ma-message { flex: 1; margin: 0; }
    @container (max-width: 640px) {
      .ma-table th:nth-child(2), .ma-table td:nth-child(2),
      .ma-table th:nth-child(3), .ma-table td:nth-child(3) { display: none; }
      .ma-table th:first-child { width: 70%; }
      .ma-table th:last-child { width: 30%; }
      .ma-table td { padding: 10px 8px; }
      .ma-button { padding: 8px 10px; }
    }
    @media (max-width: 760px) {
      .ma-bulk-grid { grid-template-columns: 1fr; }
      .ma-bulk-table-wrap { height: 260px; }
      .ma-bulk-footer { align-items: stretch; flex-direction: column; }
    }
    @media (max-width: 640px) {
      .ma-page { padding: 24px 16px 40px; }
      .ma-header { flex-direction: column; }
      .ma-header-actions { width: 100%; justify-content: space-between; }
      .ma-filters { grid-template-columns: 1fr; }
      .ma-search, .ma-modal-search { flex-direction: column; }
      .ma-current { align-items: flex-start; flex-direction: column; }
      .ma-selected-manager { align-items: stretch; flex-direction: column; }
    }
  `;

  return (
    <main className="ma-page">
      <style>{styles}</style>
      <header className="ma-header">
        <div>
          <h1>Manager Assignments</h1>
          <p>View and update reporting managers for individual users or multiple reportees.</p>
        </div>
        <div className="ma-header-actions">
          <button
            className="ma-button"
            type="button"
            disabled={bulkSaving}
            onClick={openBulkModal}
          >
            Bulk assign
          </button>
        </div>
      </header>

      <div className="ma-search">
        <input
          aria-label="Filter users by name or email"
          value={directoryQuery}
          onChange={event => setDirectoryQuery(event.target.value)}
          placeholder="Filter users by name or email"
        />
        {directoryQuery && (
          <button
            className="ma-button ma-button-secondary"
            type="button"
            disabled={loadingUsers || loadingMore}
            onClick={() => setDirectoryQuery('')}
          >
            Clear
          </button>
        )}
      </div>

      <div className="ma-filters" role="group" aria-label="Filter manager assignments">
        <label className="ma-filter-field">
          Department
          <select value={departmentFilter} onChange={event => setDepartmentFilter(event.target.value)}>
            <option value="">All departments</option>
            {filterOptions.departments.map(department => (
              <option key={department} value={department}>{department}</option>
            ))}
            {filterOptions.hasNoDepartment && <option value="__no_department__">No department</option>}
          </select>
        </label>
        <label className="ma-filter-field">
          Reporting manager status
          <select value={managerAssignmentFilter} onChange={event => setManagerAssignmentFilter(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="assigned">Assigned</option>
            <option value="unassigned">Not assigned</option>
          </select>
        </label>
        <label className="ma-filter-field">
          Reporting manager name
          <select value={managerNameFilter} onChange={event => setManagerNameFilter(event.target.value)}>
            <option value="">All managers</option>
            {filterOptions.managers.map(manager => (
              <option key={manager.value} value={manager.value}>{manager.label}</option>
            ))}
          </select>
        </label>
        <button
          className="ma-button ma-button-secondary ma-filter-reset"
          type="button"
          disabled={!hasActiveTableFilters}
          onClick={() => {
            setDepartmentFilter('');
            setManagerAssignmentFilter('all');
            setManagerNameFilter('');
          }}
        >
          Reset filters
        </button>
      </div>

      {usersError && <div className="ma-message ma-error" role="alert">{usersError}</div>}
      {photoError && <div className="ma-message ma-error" role="status">{photoError}</div>}

      <div className="ma-table-wrap">
        <table className="ma-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Department</th>
              <th>Reporting manager</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {visibleUsers.map(user => (
              <tr key={user.id}>
                <td>
                  <div className="ma-person">
                    <AzureUserAvatar
                      user={user}
                      getPhotoAccessToken={getPhotoAccessToken}
                      onPhotoError={handlePhotoError}
                    />
                    <div>
                      <strong>{user.displayName || 'Unnamed user'}</strong>
                      <span>{getUserAddress(user)}</span>
                    </div>
                  </div>
                </td>
                <td className="ma-muted">{user.department || '—'}</td>
                <td>
                  {hasAssignedManager(user) ? (
                    <div className="ma-person">
                      <span className="ma-status assigned">Assigned</span>
                      <div>
                        <strong>{user.manager.displayName}</strong>
                        <span>{getUserAddress(user.manager)}</span>
                      </div>
                    </div>
                  ) : (
                    <span className="ma-status">Not assigned</span>
                  )}
                </td>
                <td>
                  <button
                    className="ma-button ma-button-secondary"
                    type="button"
                    aria-label={`Edit reporting manager for ${user.displayName || 'user'}`}
                    onClick={() => openManagerModal(user)}
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
            {loadingUsers && users.length === 0 && (
              <tr>
                <td className="ma-empty" colSpan="4">Loading users…</td>
              </tr>
            )}
            {!loadingUsers && visibleUsers.length === 0 && !usersError && (
              <tr>
                <td className="ma-empty" colSpan="4">
                  {users.length > 0
                    ? 'No users match the selected filters.'
                    : directoryQuery.trim().length === 1
                    ? 'Type one more character to filter users.'
                    : 'No users found.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {nextPage && (
        <div className="ma-pagination">
          <button
            className="ma-button ma-button-secondary"
            type="button"
            disabled={loadingMore || loadingUsers}
            onClick={() => loadUsers(directoryQuery.trim(), true, nextPage)}
          >
            {loadingMore ? 'Loading…' : 'Load more users'}
          </button>
        </div>
      )}
      {selectedEmployee && (
        <div className="ma-overlay">
          <section
            className="ma-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ma-modal-title"
          >
            <header className="ma-modal-header">
              <div className="ma-modal-employee">
                <AzureUserAvatar
                  user={selectedEmployee}
                  getPhotoAccessToken={getPhotoAccessToken}
                  onPhotoError={handlePhotoError}
                />
                <div>
                  <h2 id="ma-modal-title">Update reporting manager</h2>
                  <p>{selectedEmployee.displayName} · {getUserAddress(selectedEmployee)}</p>
                </div>
              </div>
              <button className="ma-close" type="button" aria-label="Close dialog" onClick={closeManagerModal}>
                ×
              </button>
            </header>
            <div className="ma-modal-body">
              <label className="ma-modal-label">Current reporting manager</label>
              <div className="ma-current">
                {currentManager ? (
                  <div className="ma-person">
                    <AzureUserAvatar
                      user={currentManager}
                      getPhotoAccessToken={getPhotoAccessToken}
                      onPhotoError={handlePhotoError}
                    />
                    <div>
                      <strong>{currentManager.displayName}</strong>
                      <span>{getUserAddress(currentManager)}</span>
                    </div>
                  </div>
                ) : (
                  <span>No reporting manager assigned.</span>
                )}
                {currentManager && (
                  <button
                    className="ma-button ma-button-secondary"
                    type="button"
                    onClick={removeManager}
                    disabled={saving}
                  >
                    Remove
                  </button>
                )}
              </div>

              <label className="ma-modal-label" htmlFor="ma-manager-search">
                Choose a new reporting manager
              </label>
              <div className="ma-modal-search">
                <input
                  id="ma-manager-search"
                  value={managerQuery}
                  onChange={event => {
                    setManagerQuery(event.target.value);
                    setSelectedManager(null);
                    setManagerError('');
                    setActionMessage('');
                  }}
                  placeholder="Search by name or email"
                />
              </div>
              {managerError && <div className="ma-message ma-error" role="alert">{managerError}</div>}
              {actionMessage && <div className="ma-message ma-success" role="status">{actionMessage}</div>}
              {managerQuery.trim().length > 0 && managerQuery.trim().replace(/"/g, '').length < 2 && (
                <div className="ma-message ma-muted">Type at least 2 characters.</div>
              )}
              {managerResults.length > 0 && (
                <div className="ma-manager-list">
                  {(selectedManager
                    ? managerResults.filter(manager => manager.id === selectedManager.id)
                    : managerResults
                  ).map(manager => {
                    const isEmployee = manager.id === selectedEmployee?.id;
                    const isCurrentManager = !bulkModalOpen && manager.id === currentManager?.id;
                    const isSelected = manager.id === selectedManager?.id;
                    return (
                      <button
                        key={manager.id}
                        className={`ma-manager-option${isSelected ? ' selected' : ''}`}
                        type="button"
                        aria-pressed={isSelected}
                        disabled={saving || isEmployee || isCurrentManager}
                        onClick={() => {
                          setSelectedManager(manager);
                          setManagerError('');
                          setActionMessage('');
                        }}
                      >
                        <span className="ma-person">
                          <AzureUserAvatar
                            user={manager}
                            getPhotoAccessToken={getPhotoAccessToken}
                            onPhotoError={handlePhotoError}
                          />
                          <span>
                            <strong>{manager.displayName}</strong>
                            <span className="ma-muted">{getUserAddress(manager)}</span>
                          </span>
                        </span>
                        <span>{isEmployee ? 'Cannot select self' : isCurrentManager ? 'Current' : isSelected ? 'Selected' : 'Select'}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedManager && (
                <div className="ma-selected-manager">
                  <div className="ma-person">
                    <AzureUserAvatar
                      user={selectedManager}
                      getPhotoAccessToken={getPhotoAccessToken}
                      onPhotoError={handlePhotoError}
                    />
                    <div>
                      <strong>{selectedManager.displayName}</strong>
                      <span>{getUserAddress(selectedManager)}</span>
                      <small>Azure user ID: {selectedManager.id}</small>
                    </div>
                  </div>
                  <button
                    className="ma-button"
                    type="button"
                    onClick={assignManager}
                    disabled={saving}
                  >
                    Assign manager
                  </button>
                </div>
              )}
              {managerSearchComplete && managerResults.length === 0 && !managerError && (
                <div className="ma-message ma-muted">No matching users found.</div>
              )}
              {searchingManagers && <div className="ma-message ma-muted">Searching users…</div>}
              {saving && <div className="ma-message ma-muted">Saving changes…</div>}
            </div>
          </section>
        </div>
      )}
      {bulkModalOpen && (
        <div className="ma-overlay">
          <section
            className="ma-modal ma-bulk-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ma-bulk-modal-title"
          >
            <header className="ma-modal-header">
              <div>
                <h2 id="ma-bulk-modal-title">Bulk assign reporting manager</h2>
                <p>Choose one manager and select any number of reportees.</p>
              </div>
              <button
                className="ma-close"
                type="button"
                aria-label="Close bulk assignment"
                onClick={closeBulkModal}
                disabled={bulkSaving}
              >
                ×
              </button>
            </header>
            <div className="ma-modal-body">
              <div className="ma-bulk-grid">
                <div className="ma-bulk-panel">
                  <label className="ma-modal-label" htmlFor="ma-bulk-manager-search">Manager (select one)</label>
                  <div className="ma-bulk-search">
                    <input
                      id="ma-bulk-manager-search"
                      value={managerQuery}
                      disabled={bulkSaving}
                      onChange={event => {
                        setManagerQuery(event.target.value);
                        setSelectedManager(null);
                        setManagerError('');
                        setActionMessage('');
                        setBulkError('');
                      }}
                      placeholder="Search manager by name or email"
                    />
                    {managerQuery && (
                      <button
                        className="ma-bulk-search-clear"
                        type="button"
                        aria-label="Clear manager search"
                        title="Clear search"
                        disabled={bulkSaving}
                        onClick={() => {
                          setManagerQuery('');
                          setSelectedManager(null);
                          setManagerError('');
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {managerError && <div className="ma-message ma-error" role="alert">{managerError}</div>}
                  {managerQuery.trim().length > 0 && managerQuery.trim().replace(/"/g, '').length < 2 && (
                    <div className="ma-message ma-muted">Type at least 2 characters.</div>
                  )}
                  {searchingManagers && <div className="ma-message ma-muted">Searching managers…</div>}
                  <div className="ma-bulk-table-wrap">
                    <table className="ma-bulk-table" aria-label="Choose one manager">
                      <thead>
                        <tr><th>One</th><th>Manager</th></tr>
                      </thead>
                      <tbody>
                        {(selectedManager
                          ? managerResults.filter(manager => manager.id === selectedManager.id)
                          : managerResults
                        ).map(manager => {
                          const isReportee = selectedReporteeIds.has(manager.id);
                          const isSelected = manager.id === selectedManager?.id;
                          return (
                            <tr className={`${isSelected ? 'selected ' : ''}${isReportee ? 'disabled' : ''}`} key={manager.id}>
                              <td>
                                <input
                                  type="radio"
                                  name="bulk-manager"
                                  aria-label={`Choose ${manager.displayName} as the manager`}
                                  checked={isSelected}
                                  disabled={bulkSaving || isReportee}
                                  onChange={() => {
                                    setSelectedManager(manager);
                                    setActionMessage('');
                                    setBulkError('');
                                  }}
                                />
                              </td>
                              <td>
                                <div className="ma-bulk-person">
                                  <AzureUserAvatar
                                    user={manager}
                                    getPhotoAccessToken={getPhotoAccessToken}
                                    onPhotoError={handlePhotoError}
                                  />
                                  <div>
                                    <strong>{manager.displayName}</strong>
                                    <span>{getUserAddress(manager)}</span>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {managerSearchComplete && managerResults.length === 0 && !managerError && (
                          <tr><td colSpan="2" className="ma-empty">No managers found.</td></tr>
                        )}
                        {!searchingManagers && !managerSearchComplete && managerQuery.trim().length < 2 && (
                          <tr><td colSpan="2" className="ma-empty">Search by at least 2 characters.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="ma-bulk-panel">
                  <label className="ma-modal-label" htmlFor="ma-bulk-reportee-search">
                    Reportees (select multiple)
                  </label>
                  <div className="ma-bulk-search">
                    <input
                      id="ma-bulk-reportee-search"
                      value={reporteeQuery}
                      disabled={bulkSaving}
                      onChange={event => {
                        setReporteeQuery(event.target.value);
                        setBulkError('');
                        setActionMessage('');
                      }}
                      placeholder="Search reportees by name or email"
                    />
                    {reporteeQuery && (
                      <button
                        className="ma-bulk-search-clear"
                        type="button"
                        aria-label="Clear reportee search"
                        title="Clear search"
                        disabled={bulkSaving}
                        onClick={() => {
                          setReporteeQuery('');
                          setReporteeError('');
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {reporteeError && <div className="ma-message ma-error" role="alert">{reporteeError}</div>}
                  {reporteeQuery.trim().length > 0 && reporteeQuery.trim().length < 2 && (
                    <div className="ma-message ma-muted">Type at least 2 characters.</div>
                  )}
                  {searchingReportees && <div className="ma-message ma-muted">Searching reportees…</div>}
                  <div className="ma-bulk-table-wrap">
                    <table className="ma-bulk-table" aria-label="Choose reportees">
                      <thead>
                        <tr><th>Many</th><th>Reportee</th></tr>
                      </thead>
                      <tbody>
                        {selectedReportees.length > 0 && (
                          <>
                            <tr className="ma-bulk-section">
                              <td colSpan="2">Selected reportees ({selectedReportees.length})</td>
                            </tr>
                            {selectedReportees.map(user => (
                              <tr className="selected" key={`selected-${user.id}`}>
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={`Remove ${user.displayName || 'user'} from selected reportees`}
                                    checked={selectedReporteeIds.has(user.id)}
                                    disabled={bulkSaving}
                                    onChange={() => toggleReporteeSelection(user)}
                                  />
                                </td>
                                <td>
                                  <div className="ma-bulk-person">
                                    <AzureUserAvatar
                                      user={user}
                                      getPhotoAccessToken={getPhotoAccessToken}
                                      onPhotoError={handlePhotoError}
                                    />
                                    <div>
                                      <strong>{user.displayName || 'Unnamed user'}</strong>
                                      <span>{getUserAddress(user)}</span>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            ))}
                            <tr className="ma-bulk-section">
                              <td colSpan="2">Search results</td>
                            </tr>
                          </>
                        )}
                        {availableReporteeResults.map(user => {
                          return (
                            <tr key={user.id}>
                              <td>
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${user.displayName || 'user'} as a reportee`}
                                  checked={selectedReporteeIds.has(user.id)}
                                  disabled={bulkSaving}
                                  onChange={() => toggleReporteeSelection(user)}
                                />
                              </td>
                              <td>
                                <div className="ma-bulk-person">
                                  <AzureUserAvatar
                                    user={user}
                                    getPhotoAccessToken={getPhotoAccessToken}
                                    onPhotoError={handlePhotoError}
                                  />
                                  <div>
                                    <strong>{user.displayName || 'Unnamed user'}</strong>
                                    <span>{getUserAddress(user)}</span>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {reporteeSearchComplete && availableReporteeResults.length === 0 && !reporteeError && (
                          <tr>
                            <td colSpan="2" className="ma-empty">
                              {reporteeResults.some(user => selectedReporteeIds.has(user.id))
                                ? 'Selected reportees are shown above.'
                                : 'No available reportees found.'}
                            </td>
                          </tr>
                        )}
                        {!searchingReportees && !reporteeSearchComplete && reporteeQuery.trim().length < 2 && (
                          <tr><td colSpan="2" className="ma-empty">Search by at least 2 characters.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {reporteeNextPage && (
                    <button
                      className="ma-button ma-button-secondary"
                      type="button"
                      disabled={searchingReportees || bulkSaving}
                      onClick={loadMoreReportees}
                    >
                      {searchingReportees ? 'Loading…' : 'Load more reportees'}
                    </button>
                  )}
                </div>
              </div>

              {selectedManager && (
                <div className="ma-selected-manager">
                  <div className="ma-person">
                    <AzureUserAvatar
                      user={selectedManager}
                      getPhotoAccessToken={getPhotoAccessToken}
                      onPhotoError={handlePhotoError}
                    />
                    <div>
                      <strong>{selectedManager.displayName}</strong>
                      <span>{getUserAddress(selectedManager)}</span>
                      <small>Azure user ID: {selectedManager.id}</small>
                    </div>
                  </div>
                </div>
              )}
              <div className="ma-bulk-footer">
                {bulkProgress ? (
                  <div className="ma-message ma-muted" role="status">{bulkProgress}</div>
                ) : bulkError ? (
                  <div className="ma-message ma-error" role="alert">{bulkError}</div>
                ) : actionMessage ? (
                  <div className="ma-message ma-success" role="status">{actionMessage}</div>
                ) : (
                  <div className="ma-message ma-muted">
                    {selectedReportees.length} reportees selected
                  </div>
                )}
                <button
                  className="ma-button"
                  type="button"
                  onClick={assignManagerToSelectedUsers}
                  disabled={bulkSaving || !selectedManager || selectedReportees.length === 0}
                >
                  {bulkSaving ? 'Assigning…' : 'Assign'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default ManagerAssignments;
