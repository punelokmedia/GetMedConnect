# WhatsApp appointment notifications

GetMedConnect sends separate appointment notifications to the patient and assigned doctor through Twilio after saving a Scheduled or Confirmed booking. Rescheduling, reassignment and reopening also trigger booking notifications. Status changes use their own templates. Messages contain the appointment time in IST and booking reference. Status messages also include the new status.

## Server setup

Set these values in the API hosting environment and restart or redeploy the API. Keep credentials in server-side secrets. Use the stored `TWILIO_ACCOUNT_SID` and either `TWILIO_API_KEY_SID` with `TWILIO_API_KEY_SECRET`, or `TWILIO_AUTH_TOKEN`.

| Variable | Value |
|---|---|
| `TWILIO_WHATSAPP_FROM` | `whatsapp:+15558810348` |
| `WHATSAPP_PATIENT_TEMPLATE` | `HXd394a1c5092dfc67bb036669932f79fb` |
| `WHATSAPP_DOCTOR_TEMPLATE` | `HX6dd746fb6952dea36f67b2b689260b06` |
| `WHATSAPP_PATIENT_STATUS_TEMPLATE` | `HXdd2b0a82e545a3cc207d23e07922eb0a` |
| `WHATSAPP_DOCTOR_STATUS_TEMPLATE` | `HX25990f7d97ff1b1fb8b767828bda804d` |

Check that all four templates are approved for WhatsApp in Twilio before using them. Booking templates take the appointment date/time in IST and booking reference as variables 1 and 2. Status templates also take the new status as variable 3. Send only to recipients who have agreed to receive appointment updates on WhatsApp.

Indian mobile numbers are normalized to +91. Numbers outside India need their international country code. The admin shows separate patient and doctor send results. An accepted request still needs delivery confirmation from Twilio. A failed notification leaves the saved appointment in place.

[Twilio WhatsApp template setup](https://www.twilio.com/docs/whatsapp/tutorial/send-whatsapp-notification-messages-templates)
