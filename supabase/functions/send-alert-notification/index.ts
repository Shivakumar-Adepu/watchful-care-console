import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const resendApiKey = Deno.env.get("RESEND_API_KEY");

    if (!supabaseUrl || !supabaseKey) {
      throw new Error("Missing Supabase configuration");
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const body = await req.json();
    const { alert_type, confidence, room_number, user_id } = body;

    console.log("Received alert request:", { alert_type, confidence, room_number, user_id });

    if (!alert_type || !user_id) {
      return new Response(JSON.stringify({ error: "Missing required fields: alert_type and user_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Get active notification contacts
    const { data: contacts, error: contactsError } = await supabase
      .from("notification_contacts")
      .select("*")
      .eq("user_id", user_id)
      .eq("is_active", true);

    if (contactsError) {
      console.error("Failed to fetch contacts:", contactsError);
      throw new Error(`Failed to fetch contacts: ${contactsError.message}`);
    }

    console.log(`Found ${contacts?.length || 0} active contacts`);

    // Get notification settings
    const { data: settings } = await supabase
      .from("notification_settings")
      .select("*")
      .eq("user_id", user_id)
      .single();

    if (settings?.muted) {
      console.log("Notifications are muted for this user");
      return new Response(JSON.stringify({ success: true, message: "Notifications muted" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check threshold
    const threshold = alert_type === "Fall" ? settings?.fall_threshold :
                      alert_type === "Seizure" ? settings?.seizure_threshold :
                      settings?.respiratory_threshold;
    
    if (threshold && confidence < threshold) {
      console.log(`Confidence ${confidence} below threshold ${threshold}`);
      return new Response(JSON.stringify({ success: true, message: "Below threshold" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create alert record
    const isHighPriority = confidence >= 0.9;
    const { data: alertData, error: alertError } = await supabase
      .from("alert_logs")
      .insert({
        user_id,
        alert_type,
        confidence,
        is_high_priority: isHighPriority,
        room_number: room_number || "ICU-101",
        patient_id: `P-${Math.floor(Math.random() * 9000 + 1000)}`,
        status: "Pending",
      })
      .select()
      .single();

    if (alertError) {
      console.error("Failed to create alert:", alertError);
      throw new Error(`Failed to create alert: ${alertError.message}`);
    }

    console.log("Alert created:", alertData.id);

    // Send emails via Resend
    const notifiedContacts: string[] = [];
    const emailErrors: string[] = [];

    if (resendApiKey && settings?.email_alerts && contacts && contacts.length > 0) {
      const emailContacts = contacts.filter((c: any) => c.email);
      console.log(`Sending emails to ${emailContacts.length} contacts`);

      for (const contact of emailContacts) {
        try {
          const confidencePct = (confidence * 100).toFixed(0);
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${resendApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: "VitalsVision Alerts <onboarding@resend.dev>",
              to: [contact.email],
              subject: `🚨 EMERGENCY: ${alert_type} Detected — Room ${room_number || "ICU-101"}`,
              html: `
                <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
                  <div style="background:#dc2626;color:white;padding:16px 24px;border-radius:8px 8px 0 0;">
                    <h1 style="margin:0;font-size:20px;">🚨 Emergency Alert: ${alert_type} Detected</h1>
                  </div>
                  <div style="background:#fef2f2;padding:24px;border:1px solid #fecaca;border-radius:0 0 8px 8px;">
                    <table style="width:100%;border-collapse:collapse;">
                      <tr><td style="padding:8px 0;font-weight:bold;color:#991b1b;">Alert Type:</td><td style="padding:8px 0;color:#dc2626;font-weight:bold;font-size:18px;">${alert_type}</td></tr>
                      <tr><td style="padding:8px 0;font-weight:bold;color:#991b1b;">Room:</td><td style="padding:8px 0;">${room_number || "ICU-101"}</td></tr>
                      <tr><td style="padding:8px 0;font-weight:bold;color:#991b1b;">Confidence:</td><td style="padding:8px 0;">${confidencePct}%</td></tr>
                      <tr><td style="padding:8px 0;font-weight:bold;color:#991b1b;">Priority:</td><td style="padding:8px 0;color:${isHighPriority ? '#dc2626' : '#d97706'};font-weight:bold;">${isHighPriority ? "HIGH" : "MEDIUM"}</td></tr>
                      <tr><td style="padding:8px 0;font-weight:bold;color:#991b1b;">Time:</td><td style="padding:8px 0;">${new Date().toLocaleString()}</td></tr>
                    </table>
                    <div style="margin-top:20px;padding:12px;background:#fff;border-radius:6px;border-left:4px solid #dc2626;">
                      <p style="margin:0;font-weight:bold;color:#991b1b;">Immediate Response Required</p>
                      <p style="margin:8px 0 0;color:#6b7280;font-size:14px;">Dear ${contact.name}, please respond to this ${alert_type.toLowerCase()} alert immediately. Patient requires attention in Room ${room_number || "ICU-101"}.</p>
                    </div>
                  </div>
                  <p style="text-align:center;color:#9ca3af;font-size:11px;margin-top:16px;">VitalsVision AI Patient Monitoring System</p>
                </div>
              `,
            }),
          });

          const resBody = await res.text();
          if (res.ok) {
            notifiedContacts.push(`${contact.name} (${contact.email})`);
            console.log(`Email sent to ${contact.email}`);
          } else {
            emailErrors.push(`${contact.email}: ${resBody}`);
            console.error(`Resend error for ${contact.email}:`, resBody);
          }
        } catch (emailErr) {
          const errMsg = emailErr instanceof Error ? emailErr.message : String(emailErr);
          emailErrors.push(`${contact.email}: ${errMsg}`);
          console.error(`Email send failed for ${contact.email}:`, errMsg);
        }
      }
    } else {
      if (!resendApiKey) console.warn("RESEND_API_KEY not configured");
      if (!settings?.email_alerts) console.warn("Email alerts disabled in settings");
      if (!contacts?.length) console.warn("No active contacts found");
    }

    // Broadcast real-time notification
    try {
      const channel = supabase.channel("emergency-broadcast");
      await channel.send({
        type: "broadcast",
        event: "emergency_alert",
        payload: {
          alert_id: alertData.id,
          alert_type,
          confidence,
          room_number,
          is_high_priority: isHighPriority,
          notified_contacts: notifiedContacts,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (broadcastErr) {
      console.warn("Broadcast failed:", broadcastErr);
    }

    const response = {
      success: true,
      alert_id: alertData.id,
      notified_contacts: notifiedContacts,
      email_errors: emailErrors.length > 0 ? emailErrors : undefined,
      message: `Alert created. ${notifiedContacts.length} contact(s) emailed.`,
    };

    console.log("Response:", response);

    return new Response(JSON.stringify(response), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: unknown) {
    console.error("Error in send-alert-notification:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ success: false, error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
