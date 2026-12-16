import { createContext, useContext, useState, useEffect } from "react";
import { supabase } from "../services/supabase";
import { clearCachedActor } from "../services/activityLogs";

const AuthContext = createContext(null);
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let profileSubscription = null;
    let activeUid = null;

    const fetchProfile = async (uid) => {
      activeUid = uid;
      // Fetch initial profile
      const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).single();
      if (!error && data) {
        setProfile(data);
      } else {
        console.error("Failed to load user profile:", error);
        setProfile(null);
      }
      setLoading(false);

      // Subscribe to profile changes
      if (!profileSubscription) {
        profileSubscription = supabase
          .channel(`public:profiles:id=eq.${uid}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${uid}` },
            (payload) => {
              setProfile(payload.new);
            }
          )
          .subscribe();
      }
    };

    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        fetchProfile(currentUser.id);
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      clearCachedActor();
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        fetchProfile(currentUser.id);
      } else {
        activeUid = null;
        setProfile(null);
        setLoading(false);
        if (profileSubscription) {
          profileSubscription.unsubscribe();
          profileSubscription = null;
        }
      }
    });

    // Re-sync profile when tab regains focus or profile is mutated locally
    const handleSyncProfile = () => {
      if (activeUid && (typeof document === "undefined" || document.visibilityState === "visible")) {
        supabase.from('profiles').select('*').eq('id', activeUid).single().then(({ data, error }) => {
          if (!error && data) setProfile(data);
        });
      }
    };
    window.addEventListener("focus", handleSyncProfile);
    document.addEventListener("visibilitychange", handleSyncProfile);
    window.addEventListener("db_mutated", handleSyncProfile);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("focus", handleSyncProfile);
      document.removeEventListener("visibilitychange", handleSyncProfile);
      window.removeEventListener("db_mutated", handleSyncProfile);
      if (profileSubscription) {
        profileSubscription.unsubscribe();
      }
    };
  }, []);

  const login = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const logout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  const userRole     = profile?.role?.toLowerCase();
  const isMainAdmin  = userRole === "admin";
  const isManager    = userRole === "manager";
  const isAdmin      = isMainAdmin || isManager;
  const isOwner      = userRole === "owner";
  const isPrivileged = isAdmin || isOwner;
  const isDriver     = userRole === "driver";
  const isConductor  = userRole === "conductor";
  const canAddTrips  = isAdmin || isDriver || isConductor;
  const userId       = user?.id || null;
  const personnelId  = profile?.personnel_id || null; // Supabase uses snake_case typically
  const assignedVehicleIds = Array.isArray(profile?.assigned_vehicles) ? profile.assigned_vehicles : [];

  return (
    <AuthContext.Provider value={{ user, profile, loading, login, logout, isMainAdmin, isManager, isAdmin, isOwner, isPrivileged, isDriver, isConductor, canAddTrips, userId, personnelId, assignedVehicleIds }}>
      {children}
    </AuthContext.Provider>
  );
}
