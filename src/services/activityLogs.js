import { supabase } from "./supabase";

let cachedActor = null;

const resolveActor = async () => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { actorId: null, actorName: "System", actorRole: "system" };
    if (cachedActor && cachedActor.actorId === user.id) {
      return cachedActor;
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("name, role")
      .eq("id", user.id)
      .single();
    cachedActor = {
      actorId: user.id,
      actorName: profile?.name || user.email || "Unknown User",
      actorRole: profile?.role || "user",
    };
    return cachedActor;
  } catch {
    return { actorId: null, actorName: "Unknown User", actorRole: "user" };
  }
};

export const clearCachedActor = () => {
  cachedActor = null;
};

export const activityLogService = {
  log: async ({
    actorId,
    actorName,
    actorRole,
    action,
    entityType,
    entityId = null,
    vehiclePlate = null,
    summary,
    beforeData = null,
    afterData = null,
  }) => {
    try {
      const resolved = actorId ? { actorId, actorName, actorRole } : await resolveActor();
      const { error } = await supabase.from("activity_logs").insert({
        actor_id: resolved.actorId || null,
        actor_name: resolved.actorName || actorName || "",
        actor_role: resolved.actorRole || actorRole || "",
        action,
        entity_type: entityType,
        entity_id: entityId ? String(entityId) : null,
        vehicle_plate: vehiclePlate || null,
        summary,
        before_data: beforeData || null,
        after_data: afterData || null,
      });
      if (error) {
        console.warn("[ActivityLogs] Failed to record log:", error.message);
      }
    } catch (e) {
      console.warn("[ActivityLogs] Unexpected logging error:", e?.message || e);
    }
  },

  fetchAll: async ({ limit = 300 } = {}) => {
    const { data, error } = await supabase
      .from("activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      const msg = error.message || "";
      const tableMissing =
        msg.toLowerCase().includes("activity_logs") ||
        error.code === "42P01" ||
        error.code === "PGRST205";
      return { logs: [], tableMissing, error: msg };
    }
    return { logs: data || [], tableMissing: false, error: null };
  },

  subscribe: (callback) => {
    const channelId = `activity-logs-${Math.random().toString(36).slice(2)}`;
    let mounted = true;

    const refresh = async () => {
      const res = await activityLogService.fetchAll();
      if (mounted) callback(res);
    };

    refresh();

    const channel = supabase
      .channel(channelId)
      .on("postgres_changes", { event: "*", schema: "public", table: "activity_logs" }, refresh)
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  },
};
