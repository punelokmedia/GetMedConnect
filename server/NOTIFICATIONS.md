# Notification setup

Firebase manages doctor authentication. Creating a Firebase user does not send their password by email. Set server-only `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` to a verified Resend sender to enable doctor welcome, administrator password reset, and password-change emails. See [Resend sending API](https://resend.com/docs/api-reference/emails/send-email).

Create/reset messages contain only the registered login email and newly generated temporary password, as required for administrator-provisioned doctor accounts. Doctors must replace it before accessing patients. Password-change confirmations never contain passwords. No patient details or provider errors are included. Temporary credentials remain available once to the authenticated administrator if delivery fails; they are not stored or logged by the application. Reset uses the account's stored login email even if the public doctor profile has changed.

See WHATSAPP.md for Twilio setup. Status updates use approved `WHATSAPP_PATIENT_STATUS_TEMPLATE` and `WHATSAPP_DOCTOR_STATUS_TEMPLATE` Content SIDs with appointment date/time in IST, booking reference and status. Admin status changes and doctor updates notify after persistence. Notes-only admin edits do not notify.

Failures and missing configuration do not roll back successful account or appointment changes. Provider calls time out after ten seconds. Accepted indicates provider acceptance, not delivery. There is no durable retry queue; verify provider delivery before resending.

## Appointment booking SMS

Apply migration `012_appointment_location.sql` before deploying the API that reads the new field. The admin booking form requires an appointment location, such as a clinic address or a map link. Use separate Twilio `twilio/text` Content Templates for the patient and doctor and set these variables in the API environment.

| Variable | Value |
|---|---|
| `TWILIO_SMS_MESSAGING_SERVICE_SID` | Messaging Service SID (`MG…`) with an SMS sender |
| `SMS_PATIENT_BOOKING_LOCATION_TEMPLATE` | Content SID (`HX…`) for a message such as “Your GetMedConnect appointment is on {{1}} at {{2}}. Patient: {{3}}. Doctor: {{4}}. Please arrive on time.” |
| `SMS_DOCTOR_BOOKING_TEMPLATE` | Content SID (`HX…`) for a message such as “GetMedConnect appointment on {{1}} with patient {{2}}.” |

Variable 1 is the appointment date and time in IST for both recipients. For the patient SMS, variables 2, 3 and 4 are the admin-entered location, patient name and doctor name. For the doctor SMS, variable 2 is the patient name. `SMS_PATIENT_BOOKING_TEMPLATE` remains the optional one-variable template for bookings created without a location.

This application has enquiries and appointments, not customer registration or commerce orders. Doctor registration and resets generate passwords exceeding 12 characters; doctor password replacement/change uses an 8-128 character rule. Inputs below eight characters display `Password must contain at least 8 characters.` on client and server. Configure Firebase's password policy to match the application's eight-character minimum.
