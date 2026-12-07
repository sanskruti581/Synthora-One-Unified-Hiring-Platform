import { useState } from "react";
import { useNavigate } from "react-router-dom";

export function useProctoringConsent(scope: string) {
  const navigate = useNavigate();
  const storageKey = `synthora-proctoring-consent:${scope}`;
  const [hasConsent, setHasConsent] = useState(
    () => typeof window !== "undefined" && window.sessionStorage.getItem(storageKey) === "accepted",
  );

  const acceptConsent = () => {
    window.sessionStorage.setItem(storageKey, "accepted");
    setHasConsent(true);
  };
  const declineConsent = () => navigate("/student/dashboard", { replace: true });

  return { hasConsent, acceptConsent, declineConsent };
}
