import { supabase, notifyDbMutated } from "./supabase";
import { adminSupabase } from "./adminSupabase";
import { calcDeductions, calcOperatingExpenses, calcProfit, OPERATING_EXPENSE_KEYS, splitCustomExpenses } from "../utils/helpers";
import { activityLogService } from "./activityLogs";

const getDb = () => adminSupabase || supabase;

const calcFields = (data) => {
  const revenue = Number(data.revenue || 0);
  const operatingExpenses = calcOperatingExpenses(data.expenses);
  const operatingProfit = calcProfit(revenue, operatingExpenses);
  const totalDeductions = calcDeductions(data.deductions, data.expenses);
  const netPayable = operatingProfit - totalDeductions;

  let status = data.status || "Pending";
  let amountPaid;

  if (status === "Paid") {
    amountPaid = revenue;
  } else if (status === "Pending") {
    amountPaid = 0;
  } else if (status === "Partial") {
    amountPaid = data.amountPaid !== undefined && data.amountPaid !== "" ? Number(data.amountPaid) : 0;
    if (amountPaid >= revenue) status = "Paid";
    else if (amountPaid <= 0) status = "Pending";
  } else {
    amountPaid = data.amountPaid !== undefined && data.amountPaid !== "" ? Number(data.amountPaid) : revenue;
    status = amountPaid >= revenue ? "Paid" : (amountPaid > 0 ? "Partial" : "Pending");
  }

  return {
    totalExpenses: operatingExpenses,
    profit: operatingProfit,
    revenue,
    amountPaid,
    status,
    operatingExpenses,
    operatingProfit,
    totalDeductions,
    netPayable,
  };
};

const applyEarningsSnapshot = (data, earningsRate) => {
  const next = { ...data };
  if (next.status === "Paid") {
    if (!next.paidAt) next.paidAt = new Date().toISOString();
  }
  if (earningsRate !== undefined && earningsRate !== null) {
    next.earningsRate = earningsRate;
    next.earningsAmount = earningsRate;
  }
  return next;
};

const syncLedgers = async (tripId, data, isApproved) => {
  await supabase.from('broker_ledger').delete().eq('trip_id', tripId);
  await supabase.from('personnel_ledger').delete().eq('trip_id', tripId);

  if (!isApproved) return;

  const fields = calcFields(data);
  const date = data.date || new Date().toISOString().slice(0, 10);

  if (fields.revenue > 0) {
    await supabase.from('broker_ledger').insert({ trip_id: tripId, broker_id: data.brokerId || null, date, type: "revenue", amount: fields.revenue, notes: `Trip ${data.tripNumber || ""}` });
  }

  const exp = data.expenses || {};
  const defaultPayer = exp._defaultPayer || "Company";
  const payersObj = exp._payers || {};

  const processExpense = async (label, amount, payer) => {
    const amt = Number(amount || 0);
    if (amt <= 0) return;

    if (payer === 'Broker' && data.brokerId) {
      await supabase.from('broker_ledger').insert({ trip_id: tripId, broker_id: data.brokerId, date, type: "expense_paid", amount: amt, notes: `Trip ${data.tripNumber || ""} - ${label} Paid` });
    } else if (payer === 'Driver' && data.driverId) {
      await supabase.from('personnel_ledger').insert({ trip_id: tripId, personnel_id: data.driverId, date, type: "earning", amount: amt, notes: `Trip ${data.tripNumber || ""} - ${label} Reimbursed` });
    } else if (payer === 'Conductor' && data.conductorId) {
      await supabase.from('personnel_ledger').insert({ trip_id: tripId, personnel_id: data.conductorId, date, type: "earning", amount: amt, notes: `Trip ${data.tripNumber || ""} - ${label} Reimbursed` });
    }
  };

  for (const k of OPERATING_EXPENSE_KEYS) {
    const value = Number((k === "petrol" ? (exp.petrol ?? exp.fuel) : exp[k]) || 0);
    const payer = payersObj[k] || defaultPayer;
    const label = k.charAt(0).toUpperCase() + k.slice(1);

    if (value > 0) {
      // Direct mappings: Driver expense goes to Driver Earnings, Conductor to Conductor
      if (k === 'driver' && data.driverId) {
        await supabase.from('personnel_ledger').insert({ trip_id: tripId, personnel_id: data.driverId, date, type: "earning", amount: value, notes: `Trip ${data.tripNumber || ""} - Driver Earnings` });
      } else if (k === 'conductor' && data.conductorId) {
        await supabase.from('personnel_ledger').insert({ trip_id: tripId, personnel_id: data.conductorId, date, type: "earning", amount: value, notes: `Trip ${data.tripNumber || ""} - Conductor Earnings` });
      } else {
        // Normal reimbursement logic for everything else
        await processExpense(label, value, payer);
      }
    }
  }

  for (const c of splitCustomExpenses(exp.custom || []).operating) {
    const payer = c.paidBy || defaultPayer;
    await processExpense(c.label || "Custom", c.amount, payer);
  }

  await syncTripPersonnelPayments(tripId, data.status, date, data.tripNumber);
  notifyDbMutated('personnel_ledger', 'PATCH');
};

const syncTripPersonnelPayments = async (tripId, status, tripDate = null, tripNumber = null) => {
  await supabase
    .from('personnel_ledger')
    .delete()
    .eq('trip_id', tripId)
    .eq('type', 'payment');

  if (status !== 'Paid') return;

  const { data: earnings, error } = await supabase
    .from('personnel_ledger')
    .select('personnel_id, amount, date')
    .eq('trip_id', tripId)
    .eq('type', 'earning');

  if (error || !earnings || earnings.length === 0) return;

  const totalsByPerson = new Map();
  let fallbackDate = tripDate;
  earnings.forEach((row) => {
    if (!row.personnel_id) return;
    if (!fallbackDate && row.date) fallbackDate = row.date;
    totalsByPerson.set(
      row.personnel_id,
      (totalsByPerson.get(row.personnel_id) || 0) + Number(row.amount || 0)
    );
  });

  const payDate = fallbackDate || new Date().toISOString().slice(0, 10);
  const label = tripNumber ? `Trip ${tripNumber}` : `Trip`;

  for (const [personId, totalAmount] of totalsByPerson.entries()) {
    if (totalAmount > 0) {
      await supabase.from('personnel_ledger').insert({
        trip_id: tripId,
        personnel_id: personId,
        date: payDate,
        type: 'payment',
        amount: totalAmount,
        notes: `${label} - Auto-paid (Trip Paid)`,
      });
    }
  }
};

const toDB = (obj) => {
  const result = { ...obj };

  if (result.rejectionReason !== undefined) {
    result.expenses = {
      ...(result.expenses || {}),
      _rejectionReason: result.rejectionReason
    };
  }

  const mapping = {
    driverId: 'driver_id', conductorId: 'conductor_id', odometerStart: 'odometer_start',
    odometerEnd: 'odometer_end', approvalStatus: 'approval_status', submittedBy: 'created_by',
    paidAt: 'paid_at', earningsRate: 'earnings_rate', earningsAmount: 'earnings_amount',
    amountPaid: 'amount_paid', tripNumber: 'trip_number', brokerId: 'broker_id'
  };
  for (const [jsKey, dbKey] of Object.entries(mapping)) {
    if (jsKey in result) {
      result[dbKey] = result[jsKey];
      delete result[jsKey];
    }
  }

  // Remove any fields not in the trips table schema
  const stripKeys = [
    "totalExpenses", "profit", "operatingExpenses", "operatingProfit",
    "totalDeductions", "netPayable", "pendingEdits", "pending_edits", "rejectionReason",
    "_isDuplicated"
  ];
  stripKeys.forEach(k => delete result[k]);
  Object.keys(result).forEach(k => {
    if (k.startsWith("_")) delete result[k];
  });

  return result;
};

const fromDB = (obj) => {
  const result = { ...obj };
  const mapping = {
    driver_id: 'driverId', conductor_id: 'conductorId', odometer_start: 'odometerStart',
    odometer_end: 'odometerEnd', approval_status: 'approvalStatus', created_by: 'submittedBy',
    paid_at: 'paidAt', earnings_rate: 'earningsRate', earnings_amount: 'earningsAmount',
    amount_paid: 'amountPaid', trip_number: 'tripNumber', pending_edits: 'pendingEdits',
    broker_id: 'brokerId'
  };
  for (const [dbKey, jsKey] of Object.entries(mapping)) {
    if (dbKey in result) {
      result[jsKey] = result[dbKey];
      delete result[dbKey];
    }
  }
  result.rejectionReason = result.expenses?._rejectionReason || null;
  return result;
};

const fetchTrips = async () => {
  const { data, error } = await supabase.from('trips').select('*').order('date', { ascending: false });
  if (error) { console.error("trips fetch error:", error.message); return []; }
  return (data || []).map(fromDB);
};

export const tripService = {
  add: async (data, { userId = null, isAdmin = false, earningsRate = null, directApproval = false } = {}) => {
    const fields = calcFields(data);
    // Approved immediately if user is admin/owner or Direct Approval Workflow is enabled
    const isApproved = Boolean(isAdmin || directApproval);

    let tripData = applyEarningsSnapshot({
      ...data,
      ...fields,
      brokerId: data.brokerId || null,
      driverId: data.driverId || null,
      conductorId: data.conductorId || null,
      odometerStart: data.odometerStart ? Number(data.odometerStart) : null,
      odometerEnd: data.odometerEnd ? Number(data.odometerEnd) : null,
      approvalStatus: isApproved ? "approved" : "pending",
      submittedBy: userId,
    }, earningsRate);

    const { data: inserted, error } = await supabase
      .from('trips')
      .insert(toDB(tripData))
      .select()
      .single();

    if (error) throw error;

    await syncLedgers(inserted.id, tripData, isApproved);
    activityLogService.log({
      action: "trip_created",
      entityType: "trip",
      entityId: inserted.id,
      vehiclePlate: tripData.lorry,
      summary: `Recorded trip ${tripData.tripNumber || inserted.id} on ${tripData.lorry} (${tripData.date}) — ${tripData.location || "No location"} (${isApproved ? "Approved" : "Pending Approval"})`,
      afterData: toDB(tripData),
    });
    return { id: inserted.id };
  },

  update: async (id, data, { isAdmin = false, isPending = false, earningsRate = null, directApproval = false } = {}) => {
    const fields = calcFields(data);
    const tripData = applyEarningsSnapshot({
      ...data,
      ...fields,
      brokerId: data.brokerId || null,
      driverId: data.driverId || null,
      conductorId: data.conductorId || null,
      odometerStart: data.odometerStart ? Number(data.odometerStart) : null,
      odometerEnd: data.odometerEnd ? Number(data.odometerEnd) : null,
    }, earningsRate);

    const db = getDb();
    const { data: existingRow } = await db.from('trips').select('*').eq('id', id).maybeSingle();

    if (isPending) {
      // Driver or admin updating an unapproved pending or rejected trip:
      // update in place, keep/reset to pending (or approve if directApproval is set and user is admin), clear rejectionReason
      const cleanedExpenses = { ...(tripData.expenses || {}) };
      delete cleanedExpenses._rejectionReason;

      const shouldApprove = Boolean(directApproval);

      const finalTripData = {
        ...tripData,
        expenses: cleanedExpenses,
        approvalStatus: shouldApprove ? "approved" : "pending",
        rejectionReason: null,
      };

      const payload = toDB(finalTripData);
      const { data: updatedRows, error } = await db.from('trips').update(payload).eq('id', id).select();
      if (error) throw error;
      if (updatedRows && updatedRows.length === 0 && adminSupabase && db !== adminSupabase) {
        const { error: adminErr } = await adminSupabase.from('trips').update(payload).eq('id', id);
        if (adminErr) throw adminErr;
      }

      if (shouldApprove) {
        await syncLedgers(id, finalTripData, true);
      }
      activityLogService.log({
        action: "trip_updated",
        entityType: "trip",
        entityId: id,
        vehiclePlate: finalTripData.lorry,
        summary: `Updated pending trip ${finalTripData.tripNumber || id} on ${finalTripData.lorry} (${finalTripData.date})`,
        beforeData: existingRow || null,
        afterData: payload,
      });
      notifyDbMutated('trips', 'PATCH');
    } else if (isAdmin || directApproval) {
      // Admin (or non-admin when Direct Approval is enabled) editing an already approved trip
      const cleanedExpenses = { ...(tripData.expenses || {}) };
      delete cleanedExpenses._rejectionReason;

      const finalTripData = {
        ...tripData,
        expenses: cleanedExpenses,
        approvalStatus: "approved",
        pendingEdits: null,
        rejectionReason: null,
      };

      const payload = toDB(finalTripData);
      const { error } = await db.from('trips').update(payload).eq('id', id);
      if (error) throw error;
      await syncLedgers(id, finalTripData, true);
      activityLogService.log({
        action: "trip_updated",
        entityType: "trip",
        entityId: id,
        vehiclePlate: finalTripData.lorry,
        summary: `Edited trip ${finalTripData.tripNumber || id} on ${finalTripData.lorry} (${finalTripData.date})`,
        beforeData: existingRow || null,
        afterData: payload,
      });
      notifyDbMutated('trips', 'PATCH');
    } else {
      // Non-admin proposing an edit to an already approved trip
      const proposedPayload = toDB(tripData);
      const payload = {
        pending_edits: proposedPayload,
        approval_status: "pending_edit"
      };
      const { error } = await db.from('trips').update(payload).eq('id', id);
      if (error) throw error;
      activityLogService.log({
        action: "trip_edit_proposed",
        entityType: "trip",
        entityId: id,
        vehiclePlate: tripData.lorry || existingRow?.lorry,
        summary: `Proposed edit for trip ${tripData.tripNumber || existingRow?.trip_number || id} on ${tripData.lorry || existingRow?.lorry} (${tripData.date || existingRow?.date})`,
        beforeData: existingRow || null,
        afterData: proposedPayload,
      });
      notifyDbMutated('trips', 'PATCH');
    }
  },

  approve: async (id, trip, { earningsRate = null } = {}) => {
    const db = getDb();
    if (trip.pendingEdits) {
      const data = trip.pendingEdits;
      const fields = calcFields(data);
      const cleanedExpenses = { ...(data.expenses || {}) };
      delete cleanedExpenses._rejectionReason;

      const tripData = applyEarningsSnapshot({
        ...data,
        ...fields,
        expenses: cleanedExpenses,
        brokerId: data.brokerId || null,
        driverId: data.driverId || null,
        conductorId: data.conductorId || null,
        odometerStart: data.odometerStart ? Number(data.odometerStart) : null,
        odometerEnd: data.odometerEnd ? Number(data.odometerEnd) : null,
        approvalStatus: "approved",
        pendingEdits: null,
        rejectionReason: null,
      }, earningsRate ?? trip.earningsRate ?? trip.earningsAmount);

      const { error } = await db.from('trips').update(toDB(tripData)).eq('id', id);
      if (error) throw error;
      await syncLedgers(id, tripData, true);
      activityLogService.log({
        action: "trip_approved",
        entityType: "trip",
        entityId: id,
        vehiclePlate: tripData.lorry,
        summary: `Approved proposed edit for trip ${tripData.tripNumber || id} on ${tripData.lorry}`,
        beforeData: toDB(trip),
        afterData: toDB(tripData),
      });
      notifyDbMutated('trips', 'PATCH');
    } else {
      const cleanedExpenses = { ...(trip.expenses || {}) };
      delete cleanedExpenses._rejectionReason;

      const tripData = applyEarningsSnapshot({
        expenses: cleanedExpenses,
        approvalStatus: "approved",
        rejectionReason: null,
      }, earningsRate ?? trip.earningsRate ?? trip.earningsAmount);

      const { error } = await db.from('trips').update(toDB(tripData)).eq('id', id);
      if (error) throw error;
      await syncLedgers(id, { ...trip, ...tripData }, true);
      activityLogService.log({
        action: "trip_approved",
        entityType: "trip",
        entityId: id,
        vehiclePlate: trip.lorry,
        summary: `Approved trip ${trip.tripNumber || id} on ${trip.lorry} (${trip.date})`,
        afterData: toDB({ ...trip, ...tripData }),
      });
      notifyDbMutated('trips', 'PATCH');
    }
  },

  reject: async (id, trip, reason = "Rejected by administrator.") => {
    const db = getDb();
    if (trip.approvalStatus === "pending_edit") {
      const { error } = await db.from('trips').update({
        approval_status: "approved",
        pending_edits: null,
      }).eq('id', id);
      if (error) throw error;
      activityLogService.log({
        action: "trip_rejected",
        entityType: "trip",
        entityId: id,
        vehiclePlate: trip.lorry,
        summary: `Rejected proposed edit for trip ${trip.tripNumber || id} on ${trip.lorry}`,
      });
      notifyDbMutated('trips', 'PATCH');
    } else {
      const exp = { ...(trip.expenses || {}), _rejectionReason: reason || "Rejected by administrator." };
      const { error } = await db.from('trips').update({
        approval_status: "rejected",
        expenses: exp,
      }).eq('id', id);
      if (error) throw error;
      await syncLedgers(id, trip, false);
      activityLogService.log({
        action: "trip_rejected",
        entityType: "trip",
        entityId: id,
        vehiclePlate: trip.lorry,
        summary: `Rejected trip ${trip.tripNumber || id} on ${trip.lorry} — ${reason || "Rejected by administrator."}`,
      });
      notifyDbMutated('trips', 'PATCH');
    }
  },

  delete: async (id) => {
    const db = getDb();
    const { data: existingRow } = await db.from('trips').select('*').eq('id', id).maybeSingle();
    const { data: deletedRows, error } = await db.from('trips').delete().eq('id', id).select();
    if (error) throw error;
    if (deletedRows && deletedRows.length === 0 && adminSupabase && db !== adminSupabase) {
      const { error: adminErr } = await adminSupabase.from('trips').delete().eq('id', id);
      if (adminErr) throw adminErr;
    }
    await syncLedgers(id, {}, false);
    activityLogService.log({
      action: "trip_deleted",
      entityType: "trip",
      entityId: id,
      vehiclePlate: existingRow?.lorry || null,
      summary: `Deleted trip ${existingRow?.trip_number || id}${existingRow?.lorry ? ` on ${existingRow.lorry}` : ""}`,
      beforeData: existingRow || null,
    });
    notifyDbMutated('trips', 'DELETE');
  },

  markPaid: async (id, amountPaid, status) => {
    const db = getDb();
    const isPaid = status === "Paid";
    const { data: tripRow } = await db
      .from('trips')
      .select('date, trip_number, approval_status')
      .eq('id', id)
      .maybeSingle();

    const { error } = await db.from('trips').update({
      amount_paid: Number(amountPaid),
      status,
      earnings_rate: null,
      earnings_amount: 0,
      paid_at: isPaid ? new Date().toISOString() : null,
    }).eq('id', id);
    if (error) throw error;

    if (!tripRow || !tripRow.approval_status || tripRow.approval_status === 'approved' || tripRow.approval_status === 'pending_edit') {
      await syncTripPersonnelPayments(id, status, tripRow?.date || null, tripRow?.trip_number || null);
    }
    notifyDbMutated('trips', 'PATCH');
  },

  bulkUpdateDate: async (tripIds = [], newDate, { oldDate = "", plates = [] } = {}) => {
    if (!Array.isArray(tripIds) || tripIds.length === 0) throw new Error("No trips selected");
    if (!newDate) throw new Error("New date is required");

    const db = getDb();
    const { error } = await db
      .from('trips')
      .update({ date: newDate })
      .in('id', tripIds);
    if (error) throw error;

    // Keep linked ledger dates in sync
    await supabase.from('broker_ledger').update({ date: newDate }).in('trip_id', tripIds);
    await supabase.from('personnel_ledger').update({ date: newDate }).in('trip_id', tripIds);

    activityLogService.log({
      action: "trip_updated",
      entityType: "trip",
      entityId: tripIds[0],
      vehiclePlate: plates.length === 1 ? plates[0] : (plates.join(", ") || null),
      summary: `Bulk changed date for ${tripIds.length} trip${tripIds.length === 1 ? "" : "s"} from ${oldDate || "previous date"} to ${newDate}`,
      beforeData: { date: oldDate, count: tripIds.length },
      afterData: { date: newDate, count: tripIds.length },
    });

    notifyDbMutated('trips', 'PATCH');
    notifyDbMutated('personnel_ledger', 'PATCH');
  },

  fetchAll: async () => fetchTrips(),

  subscribe: (callback) => {
    const channelId = `trips-${Math.random().toString(36).slice(2)}`;
    let mounted = true;

    const refresh = async () => {
      const data = await fetchTrips();
      if (mounted) callback(data);
    };

    refresh();

    const channel = supabase
      .channel(channelId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, refresh)
      .subscribe();

    const unsubscribe = () => {
      mounted = false;
      supabase.removeChannel(channel);
    };

    return unsubscribe;
  }
};
