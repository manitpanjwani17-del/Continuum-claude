import React from "react";
import { useNavigate } from "react-router-dom";

// Central "Get Extension" button. Triggers the actual .zip download
// via the backend endpoint and then navigates to the /install guide.
export const GetExtensionButton = ({ variant = "primary", label = "Get Extension", testId = "get-extension-btn", children }) => {
  const nav = useNavigate();
  const BACKEND = process.env.REACT_APP_BACKEND_URL;

  const onClick = (e) => {
    e.preventDefault();
    const url = `${BACKEND}/api/extension/download`;
    // fire the download
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noopener";
    a.download = "continuum-extension-v1.0.0.zip";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // mark so the /install page's auto-download effect doesn't fire a second time
    try { sessionStorage.setItem("ct_install_downloaded", "1"); } catch {}
    // navigate to install guide
    setTimeout(() => nav("/install"), 200);
  };

  const cls = variant === "primary" ? "btn-primary" : "btn-secondary";
  return (
    <button onClick={onClick} className={cls} data-testid={testId}>
      {children || (
        <>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 1v9m0 0l-3-3m3 3l3-3M2 12h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          {label}
        </>
      )}
    </button>
  );
};
