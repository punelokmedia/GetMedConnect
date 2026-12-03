# WhatsApp appointment notifications

GetMedConnect sends separate appointment notifications to the patient and assigned doctor through Twilio after saving a Scheduled or Confirmed booking. Rescheduling, reassignment and reopening also trigger booking notifications. Status changes use their own templates.

## Server setup

Set these values in the API hosting environment and restart or redeploy the API. Keep credentials in server-side secrets. Use the stored `TWILIO_ACCOUNT_SID` and either `TWILIO_API_KEY_SID` with `TWILIO_API_KEY_SECRET`, or `TWILIO_AUTH_TOKEN`.

| Variable | Value |
|---|---|
| `TWILIO_WHATSAPP_FROM` | `whatsapp:+15558531395` |
| `WHATSAPP_PATIENT_TEMPLATE` | `HXd394a1c5092dfc67bb036669932f79fb` |
| `WHATSAPP_PATIENT_BOOKING_NO_REFERENCE_TEMPLATE` | `HX2c925261fda210786b279911b64e40af` |
| `WHATSAPP_DOCTOR_TEMPLATE` | `HX6dd746fb6952dea36f67b2b689260b06` |
| `WHATSAPP_PATIENT_STATUS_TEMPLATE` | `HXdd2b0a82e545a3cc207d23e07922eb0a` |
| `WHATSAPP_DOCTOR_STATUS_TEMPLATE` | `HX25990f7d97ff1b1fb8b767828bda804d` |

Check the templates' WhatsApp approval in Twilio before using them. Set `WHATSAPP_PATIENT_BOOKING_NO_REFERENCE_TEMPLATE` to enable the patient booking notice with only the appointment date and time in IST as variable 1. Other booking templates take the appointment date and time and booking reference as variables 1 and 2. Status templates also take the new status as variable 3. Send only to recipients who have agreed to receive appointment updates on WhatsApp.

Indian mobile numbers are normalized to +91. Numbers outside India need their international country code. The admin shows separate patient and doctor send results. An accepted request still needs delivery confirmation from Twilio. A failed notification leaves the saved appointment in place.

[Twilio WhatsApp template setup](https://www.twilio.com/docs/whatsapp/tutorial/send-whatsapp-notification-messages-templates)

## Admin delivery history and campaigns

The **WhatsApp** page shows the latest 20 appointment message results from the current admin session, including WhatsApp and SMS for each recipient. **Refresh delivery** checks Twilio for pending messages. **Clear results**, reloading the app, and signing out clear the appointment results. Deploy the API that stops writing appointment history before applying migration `014_clear_appointment_delivery_history.sql` to remove previously stored appointment delivery rows.

Apply migration `011_whatsapp_messaging.sql` for marketing campaigns. Campaigns use approved templates in the Marketing category and contacts with a recorded WhatsApp marketing opt-in. Record opt-outs in the same page. The campaign stores one message per distinct phone number. Keep the page open during dispatch, or use **Resume dispatch** to continue the pending recipients after leaving the page. Check campaign delivery history for the outcome of each send.
