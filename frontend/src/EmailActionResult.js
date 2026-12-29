import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

export default function EmailActionResult() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const status = searchParams.get('status') || 'error';
  const resource = searchParams.get('resource') || 'request';
  const id = searchParams.get('id');
  const message = searchParams.get('message');

  const approved = status === 'approved';
  const rejected = status === 'rejected';
  const title = approved ? 'Request Approved' : rejected ? 'Request Rejected' : 'Unable to Process Action';
  const detail = approved
    ? 'The approval was completed successfully.'
    : rejected
      ? 'The request was rejected successfully.'
      : message || 'The email action could not be processed.';

  const viewRequest = () => {
    if (!id) {
      navigate('/');
      return;
    }
    if (resource === 'onboarding') navigate(`/hr-request/${id}`);
    else if (resource === 'offboarding') navigate(`/offboarding-request/${id}`);
    else navigate(`/requests/${id}`);
  };

  const color = approved ? '#16a34a' : rejected ? '#dc2626' : '#d97706';

  return (
    <div style={{
      minHeight: '70vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
    }}>
      <div style={{
        width: '100%',
        maxWidth: '520px',
        textAlign: 'center',
        background: '#fff',
        border: '1px solid #e2e8f0',
        borderRadius: '16px',
        padding: '36px',
        boxShadow: '0 12px 32px rgba(15,23,42,.12)',
      }}>
        <div style={{
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          margin: '0 auto 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: `${color}18`,
          color,
          fontSize: '32px',
          fontWeight: 800,
        }}>
          {approved ? '✓' : rejected ? '✕' : '!'}
        </div>
        <h1 style={{ margin: '0 0 10px', color: '#0f172a', fontSize: '24px' }}>{title}</h1>
        <p style={{ margin: '0 0 24px', color: '#64748b', lineHeight: 1.6 }}>{detail}</p>
        {id && (
          <button
            type="button"
            onClick={viewRequest}
            style={{
              border: 0,
              borderRadius: '8px',
              background: '#002060',
              color: '#fff',
              padding: '11px 18px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            View Request
          </button>
        )}
      </div>
    </div>
  );
}
