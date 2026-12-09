// Generated from FastAPI/Pydantic contracts. Do not edit manually.
export interface paths {
    "/accounts/enterprises": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Enterprise Accounts */
        get: operations["list_enterprise_accounts_accounts_enterprises_get"];
        put?: never;
        /** Create Enterprise Account */
        post: operations["create_enterprise_account_accounts_enterprises_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/enterprises/location-suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Search Enterprise Locations */
        get: operations["search_enterprise_locations_accounts_enterprises_location_suggestions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/enterprises/{account_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Enterprise Account */
        patch: operations["update_enterprise_account_accounts_enterprises__account_id__patch"];
        trace?: never;
    };
    "/accounts/enterprises/{account_id}/closures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Enterprise Closures */
        get: operations["list_enterprise_closures_accounts_enterprises__account_id__closures_get"];
        put?: never;
        /** Add Enterprise Closure */
        post: operations["add_enterprise_closure_accounts_enterprises__account_id__closures_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/enterprises/{account_id}/closures/{closure_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove Enterprise Closure */
        delete: operations["remove_enterprise_closure_accounts_enterprises__account_id__closures__closure_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/enterprises/{account_or_enterprise_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Enterprise Account */
        get: operations["get_enterprise_account_accounts_enterprises__account_or_enterprise_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/enterprises/{account_or_enterprise_id}/display-image": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Enterprise Display Image */
        get: operations["get_enterprise_display_image_accounts_enterprises__account_or_enterprise_id__display_image_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/lgu": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Lgu Accounts */
        get: operations["list_lgu_accounts_accounts_lgu_get"];
        put?: never;
        /** Create Lgu Account */
        post: operations["create_lgu_account_accounts_lgu_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/lgu/{account_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Lgu Account */
        patch: operations["update_lgu_account_accounts_lgu__account_id__patch"];
        trace?: never;
    };
    "/accounts/{account_id}/activation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Resend Activation */
        post: operations["resend_activation_accounts__account_id__activation_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/{account_id}/email-change-request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Resolve Verified Account Email Change Request */
        patch: operations["resolve_verified_account_email_change_request_accounts__account_id__email_change_request_patch"];
        trace?: never;
    };
    "/accounts/{account_id}/password-reset": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send Account Password Reset
         * @description Send the self-service password reset code to an account on its owner's behalf.
         */
        post: operations["send_account_password_reset_accounts__account_id__password_reset_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/accounts/{account_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Account Status */
        patch: operations["update_account_status_accounts__account_id__status_patch"];
        trace?: never;
    };
    "/activity-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Activity Logs */
        get: operations["list_activity_logs_activity_logs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/activity-logs/cleanup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Cleanup Status */
        get: operations["get_cleanup_status_activity_logs_cleanup_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/activity-logs/purge-expired": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Purge Expired Logs */
        post: operations["purge_expired_logs_activity_logs_purge_expired_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/account-activation/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Complete Activation */
        post: operations["complete_activation_auth_account_activation_complete_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/account-activation/validate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Validate Activation Link */
        post: operations["validate_activation_link_auth_account_activation_validate_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/change-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Change Password */
        post: operations["change_password_auth_change_password_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/email-change/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verify Email Change Link */
        post: operations["verify_email_change_link_auth_email_change_verify_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/forgot-password/request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Forgot Password Request */
        post: operations["forgot_password_request_auth_forgot_password_request_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/forgot-password/reset": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Forgot Password Reset */
        post: operations["forgot_password_reset_auth_forgot_password_reset_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/forgot-password/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Forgot Password Verify */
        post: operations["forgot_password_verify_auth_forgot_password_verify_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Login */
        post: operations["login_auth_login_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/login/two-factor": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Login Two Factor
         * @description The second sign-in step: a code from the authenticator app, or a one-time recovery code.
         */
        post: operations["login_two_factor_auth_login_two_factor_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Logout */
        post: operations["logout_auth_logout_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Me */
        get: operations["me_auth_me_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/preferences": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Preferences */
        get: operations["get_preferences_auth_preferences_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Preferences */
        patch: operations["update_preferences_auth_preferences_patch"];
        trace?: never;
    };
    "/auth/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Profile */
        patch: operations["update_profile_auth_profile_patch"];
        trace?: never;
    };
    "/auth/profile/building-capacity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Building Capacity */
        patch: operations["update_building_capacity_auth_profile_building_capacity_patch"];
        trace?: never;
    };
    "/auth/profile/business-email-change": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Business Email Change Status */
        get: operations["get_business_email_change_status_auth_profile_business_email_change_get"];
        put?: never;
        /** Request Business Email Change */
        post: operations["request_business_email_change_auth_profile_business_email_change_post"];
        /** Cancel Business Email Change */
        delete: operations["cancel_business_email_change_auth_profile_business_email_change_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/profile/closures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Own Closures */
        get: operations["list_own_closures_auth_profile_closures_get"];
        put?: never;
        /** Add Own Closure */
        post: operations["add_own_closure_auth_profile_closures_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/profile/closures/{closure_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove Own Closure */
        delete: operations["remove_own_closure_auth_profile_closures__closure_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/profile/contact-number-change": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request Contact Number Change */
        post: operations["request_contact_number_change_auth_profile_contact_number_change_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/profile/display-image": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Profile Display Image */
        patch: operations["update_profile_display_image_auth_profile_display_image_patch"];
        trace?: never;
    };
    "/auth/profile/enterprise-name-change": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Request Enterprise Name Change */
        post: operations["request_enterprise_name_change_auth_profile_enterprise_name_change_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/profile/lead-admin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Lead Admin Name */
        patch: operations["update_lead_admin_name_auth_profile_lead_admin_patch"];
        trace?: never;
    };
    "/auth/profile/opening-hours": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Own Opening Hours */
        patch: operations["update_own_opening_hours_auth_profile_opening_hours_patch"];
        trace?: never;
    };
    "/auth/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Restore Session */
        post: operations["restore_session_auth_session_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List Sessions
         * @description Every device signed in to this account: this one first, then the most recently used.
         */
        get: operations["list_sessions_auth_sessions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/sessions/revoke-others": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign Out Other Sessions
         * @description Sign out every other device. This device keeps its session and token.
         */
        post: operations["sign_out_other_sessions_auth_sessions_revoke_others_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/sessions/{session_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Sign Out Session
         * @description Sign out one other device. Its next request is refused.
         */
        delete: operations["sign_out_session_auth_sessions__session_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/support-request": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Create Support Request
         * @description The sign-in page's Contact support form: a Sign-in help request for IT.
         */
        post: operations["create_support_request_auth_support_request_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/system-notice": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get System Notice
         * @description The maintenance notice, if one is on: the sign-in screens show it before anyone signs in.
         */
        get: operations["get_system_notice_auth_system_notice_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/system-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get System Settings */
        get: operations["get_system_settings_auth_system_settings_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update System Settings */
        patch: operations["update_system_settings_auth_system_settings_patch"];
        trace?: never;
    };
    "/auth/two-factor/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm Setup
         * @description Turn it on with a code from the app; the recovery codes are returned this once.
         */
        post: operations["confirm_setup_auth_two_factor_confirm_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/two-factor/disable": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Disable
         * @description Turn it off after the current password is confirmed. A wrong password is a 400, not a
         *     401, so the web portal does not read it as an expired session.
         */
        post: operations["disable_auth_two_factor_disable_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/two-factor/setup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start Setup
         * @description A new key for the authenticator app. Nothing changes at sign-in until it is confirmed.
         */
        post: operations["start_setup_auth_two_factor_setup_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health */
        get: operations["health_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        /** Health */
        head: operations["health_health_head"];
        patch?: never;
        trace?: never;
    };
    "/mail/deliveries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Email Deliveries */
        get: operations["list_email_deliveries_mail_deliveries_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/mail/deliveries/{delivery_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Email Delivery */
        get: operations["get_email_delivery_mail_deliveries__delivery_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/mail/deliveries/{delivery_id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Retry Email Delivery */
        post: operations["retry_email_delivery_mail_deliveries__delivery_id__retry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/maintenance/retention": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Retention Status */
        get: operations["get_retention_status_maintenance_retention_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/maintenance/retention/run": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Run Retention Now */
        post: operations["run_retention_now_maintenance_retention_run_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/alerts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List Alerts
         * @description Every alert happening now: busier than usual, and cameras not counting.
         */
        get: operations["list_alerts_operational_alerts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/assistant/questions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Ask Question
         * @description Answer an Admin's question about San Pedro's establishments from TANAW's own records.
         */
        post: operations["ask_question_operational_assistant_questions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/assistant/suggestions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Suggestions
         * @description Questions to start with, in English and Tagalog.
         */
        get: operations["get_suggestions_operational_assistant_suggestions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/desktop/backup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Enterprise Desktop Backup */
        get: operations["get_enterprise_desktop_backup_operational_desktop_backup_get"];
        /** Save Enterprise Desktop Backup */
        put: operations["save_enterprise_desktop_backup_operational_desktop_backup_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/desktop/connection-gap": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Report Connection Gap
         * @description The desktop app reports, once it reconnects, how long it could not reach TANAW.
         */
        post: operations["report_connection_gap_operational_desktop_connection_gap_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/desktop/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Report Desktop Event */
        post: operations["report_desktop_event_operational_desktop_events_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/desktop/report-submissions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List Desktop Report Submissions
         * @description The calling enterprise's own reports, newest first: whether each waits for staff review,
         *     was accepted, or is in a consolidated report. Each carries its full payload, day-by-day
         *     counting included, so the desktop can rebuild a report sent from another computer.
         */
        get: operations["list_desktop_report_submissions_operational_desktop_report_submissions_get"];
        put?: never;
        /** Ingest Desktop Report Submission */
        post: operations["ingest_desktop_report_submission_operational_desktop_report_submissions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/desktop/telemetry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Ingest Desktop Telemetry */
        post: operations["ingest_desktop_telemetry_operational_desktop_telemetry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/enterprise-health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List Enterprise Health Summaries
         * @description Every enterprise account's desktop app and cameras, invited and deactivated included.
         */
        get: operations["list_enterprise_health_summaries_operational_enterprise_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/enterprise-health/{enterprise_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Enterprise Health Summary */
        get: operations["get_enterprise_health_summary_operational_enterprise_health__enterprise_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/enterprise-health/{enterprise_id}/today": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Enterprise Health Strip
         * @description Each camera's day so far, hour by hour, from today's check-ins and the opening hours.
         */
        get: operations["get_enterprise_health_strip_operational_enterprise_health__enterprise_id__today_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/map-enterprises": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Map Enterprises */
        get: operations["list_map_enterprises_operational_map_enterprises_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Notifications */
        get: operations["list_notifications_operational_notifications_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/notifications/enterprise": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create Enterprise Notification */
        post: operations["create_enterprise_notification_operational_notifications_enterprise_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/notifications/{notification_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Notification Read Status */
        patch: operations["update_notification_read_status_operational_notifications__notification_id__patch"];
        trace?: never;
    };
    "/operational/reports/enterprises": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Report Enterprises */
        get: operations["list_report_enterprises_operational_reports_enterprises_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/reports/final": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Final Report Submissions */
        get: operations["list_final_report_submissions_operational_reports_final_get"];
        put?: never;
        /** Generate Final Report */
        post: operations["generate_final_report_operational_reports_final_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/reports/final/{report_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Final Report Workflow Status */
        patch: operations["update_final_report_workflow_status_operational_reports_final__report_id__status_patch"];
        trace?: never;
    };
    "/operational/reports/intake": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List Intake Report Submissions
         * @description Reports for review, newest first. Each payload leaves out the day-by-day detail (the
         *     counting snapshot and daily origins); the desktop's own list carries it.
         */
        get: operations["list_intake_report_submissions_operational_reports_intake_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/reports/intake/months": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List Intake Report Months With Reports
         * @description The reporting months that have reports, newest first, for choosing a month.
         */
        get: operations["list_intake_report_months_with_reports_operational_reports_intake_months_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/reports/intake/{report_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Intake Report Status */
        patch: operations["update_intake_report_status_operational_reports_intake__report_id__status_patch"];
        trace?: never;
    };
    "/operational/reports/intake/{report_id}/verification": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Intake Report Verification
         * @description What the establishment provided to vouch for a report (who submitted it, the declaration
         *     they acknowledged and their signature, with TANAW's receipt time) and who accepted and
         *     consolidated it. Read only. An establishment reads only its own reports.
         */
        get: operations["get_intake_report_verification_operational_reports_intake__report_id__verification_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Request Summaries */
        get: operations["list_request_summaries_operational_requests_get"];
        put?: never;
        /** Send Request */
        post: operations["send_request_operational_requests_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Read Requests */
        post: operations["read_requests_operational_requests_read_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests/{request_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Request */
        get: operations["get_request_operational_requests__request_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests/{request_id}/attachments/{attachment_index}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Request Attachment */
        get: operations["get_request_attachment_operational_requests__request_id__attachments__attachment_index__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests/{request_id}/group": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Move Request */
        patch: operations["move_request_operational_requests__request_id__group_patch"];
        trace?: never;
    };
    "/operational/requests/{request_id}/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reply To Request */
        post: operations["reply_to_request_operational_requests__request_id__messages_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests/{request_id}/notes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add Note For It */
        post: operations["add_note_for_it_operational_requests__request_id__notes_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests/{request_id}/reopen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reopen */
        post: operations["reopen_operational_requests__request_id__reopen_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests/{request_id}/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Start On Request */
        post: operations["start_on_request_operational_requests__request_id__start_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/requests/{request_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change Request Status */
        patch: operations["change_request_status_operational_requests__request_id__status_patch"];
        trace?: never;
    };
    "/operational/telemetry/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Summary */
        get: operations["get_summary_operational_telemetry_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/visitor-insights": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Admin Visitor Insights */
        get: operations["get_admin_visitor_insights_operational_visitor_insights_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/operational/visitor-insights/ranking": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Admin Visitor Ranking
         * @description Visitors per enterprise for a date range, from monthly reports and camera counts.
         */
        get: operations["get_admin_visitor_ranking_operational_visitor_insights_ranking_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ready/email": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Email Readiness */
        get: operations["email_readiness_ready_email_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        /** Email Readiness */
        head: operations["email_readiness_ready_email_head"];
        patch?: never;
        trace?: never;
    };
    "/ready/maintenance": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Maintenance Readiness */
        get: operations["maintenance_readiness_ready_maintenance_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        /** Maintenance Readiness */
        head: operations["maintenance_readiness_ready_maintenance_head"];
        patch?: never;
        trace?: never;
    };
    "/ready/realtime": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Realtime Readiness */
        get: operations["realtime_readiness_ready_realtime_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        /** Realtime Readiness */
        head: operations["realtime_readiness_ready_realtime_head"];
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** AccountActivationCompleteRequest */
        AccountActivationCompleteRequest: {
            /** Newpassword */
            newPassword: string;
            /** Token */
            token: string;
        };
        /** AccountActivationCompleteResponse */
        AccountActivationCompleteResponse: {
            /** Role */
            role: string;
            /**
             * Status
             * @constant
             */
            status: "ok";
        };
        /** AccountActivationValidateRequest */
        AccountActivationValidateRequest: {
            /** Token */
            token: string;
        };
        /** AccountActivationValidateResponse */
        AccountActivationValidateResponse: {
            /** Displayname */
            displayName: string;
            /**
             * Expiresat
             * Format: date-time
             */
            expiresAt: string;
            /** Role */
            role: string;
        };
        /** AccountChangeRequestResponse */
        AccountChangeRequestResponse: {
            /** Message */
            message: string;
            /** Status */
            status: string;
        };
        /** AccountChangeSummary */
        AccountChangeSummary: {
            /** Canapprove */
            canApprove: boolean;
            /** Currentvalue */
            currentValue?: string | null;
            /**
             * Field
             * @enum {string}
             */
            field: "businessEmail" | "contactNumber" | "enterpriseName";
            /** Label */
            label: string;
            /** Requestedvalue */
            requestedValue: string;
            /** Verification */
            verification?: ("pending_verification" | "verified" | "expired") | null;
        };
        /** AccountEmailChangeRequestResolution */
        AccountEmailChangeRequestResolution: {
            /**
             * Action
             * @enum {string}
             */
            action: "approve" | "decline";
        };
        /** AccountEmailChangeStatusResponse */
        AccountEmailChangeStatusResponse: {
            /**
             * Expiresat
             * Format: date-time
             */
            expiresAt: string;
            /** Isverified */
            isVerified: boolean;
            /** Requestid */
            requestId: string;
            /**
             * Requestedemail
             * Format: email
             */
            requestedEmail: string;
            /**
             * Status
             * @enum {string}
             */
            status: "pending_verification" | "verified" | "expired";
        };
        /** AccountEmailChangeVerifyRequest */
        AccountEmailChangeVerifyRequest: {
            /** Token */
            token: string;
        };
        /** AccountEmailChangeVerifyResponse */
        AccountEmailChangeVerifyResponse: {
            /** Displayname */
            displayName: string;
            /**
             * Requestedemail
             * Format: email
             */
            requestedEmail: string;
            /**
             * Status
             * @constant
             */
            status: "verified";
        };
        /**
         * AccountInvitation
         * @description The newest activation link sent to an account that has not been activated yet.
         */
        AccountInvitation: {
            /** Expired */
            expired: boolean;
            /**
             * Expiresat
             * Format: date-time
             */
            expiresAt: string;
            /**
             * Sentat
             * Format: date-time
             */
            sentAt: string;
        };
        /** AccountPasswordResetSent */
        AccountPasswordResetSent: {
            /** Sentto */
            sentTo: string;
        };
        /** AccountPreferences */
        AccountPreferences: {
            /**
             * Textsize
             * @default default
             * @enum {string}
             */
            textSize: "small" | "default" | "large" | "extra-large";
            /**
             * Theme
             * @default system
             * @enum {string}
             */
            theme: "light" | "dark" | "system";
        };
        /** AccountProfileChangeRequest */
        AccountProfileChangeRequest: {
            /** Canapprove */
            canApprove: boolean;
            /** Expiresat */
            expiresAt?: string | null;
            /** Isverified */
            isVerified: boolean;
            /** Label */
            label: string;
            /** Requestid */
            requestId?: string | null;
            /** Requestedat */
            requestedAt?: string | null;
            /** Requestedbyaccountid */
            requestedByAccountId?: string | null;
            /** Requestedbyname */
            requestedByName?: string | null;
            /** Requestedvalue */
            requestedValue: string;
            /**
             * Status
             * @enum {string}
             */
            status: "pending_verification" | "verified" | "pending_review" | "expired";
            /**
             * Type
             * @enum {string}
             */
            type: "businessEmail" | "contactNumber" | "enterpriseName";
        };
        /** AccountStatusUpdate */
        AccountStatusUpdate: {
            /**
             * Status
             * @enum {string}
             */
            status: "active" | "inactive";
        };
        /** AccountSummary */
        AccountSummary: {
            /** Address */
            address: string | null;
            attraction?: components["schemas"]["AttractionClassification"] | null;
            /** Attractiondescription */
            attractionDescription?: string | null;
            /** Barangay */
            barangay: string | null;
            /** Buildingcapacity */
            buildingCapacity: number;
            /** Category */
            category: string | null;
            /**
             * Createdat
             * Format: date-time
             */
            createdAt: string;
            /** Deactivatedat */
            deactivatedAt?: string | null;
            /** Deactivatedbyname */
            deactivatedByName?: string | null;
            /**
             * Displayimageversion
             * @description A short hash of the stored profile logo that changes with every new upload; null when there is no logo.
             */
            displayImageVersion?: string | null;
            /** Displayname */
            displayName: string;
            /** Email */
            email: string;
            /** Enterpriseid */
            enterpriseId: string | null;
            /** Enterprisename */
            enterpriseName: string | null;
            /** Firstname */
            firstName: string | null;
            /** Gatewaystatus */
            gatewayStatus: string | null;
            /**
             * Hasdisplayimage
             * @description Whether the account has a profile logo on record. The image itself is served separately, never in the summary.
             * @default false
             */
            hasDisplayImage: boolean;
            /** Id */
            id: string;
            invitation?: components["schemas"]["AccountInvitation"] | null;
            /** Isactivated */
            isActivated: boolean;
            /**
             * Isprotecteddefault
             * @default false
             */
            isProtectedDefault: boolean;
            /** Lastloginat */
            lastLoginAt: string | null;
            /** Lastname */
            lastName: string | null;
            /** Latitude */
            latitude: number | null;
            /** Locationupdatedat */
            locationUpdatedAt: string | null;
            /** Longitude */
            longitude: number | null;
            /** Managername */
            managerName: string | null;
            openingHours?: components["schemas"]["OpeningHours"] | null;
            /** Phone */
            phone: string | null;
            /** Profilechangerequests */
            profileChangeRequests?: components["schemas"]["AccountProfileChangeRequest"][];
            /** Role */
            role: string;
            /** Status */
            status: string;
            /** Title */
            title: string;
        };
        /**
         * ActiveSession
         * @description A signed-in device. ``id`` is an opaque handle for signing it out, never a token.
         */
        ActiveSession: {
            /** Browsername */
            browserName?: string | null;
            /**
             * Clientkind
             * @enum {string}
             */
            clientKind: "browser" | "desktop_app" | "unknown";
            /** Current */
            current: boolean;
            /**
             * Devicetype
             * @enum {string}
             */
            deviceType: "desktop" | "mobile" | "tablet" | "unknown";
            /** Id */
            id: string;
            /**
             * Lastactiveat
             * Format: date-time
             */
            lastActiveAt: string;
            /** Osname */
            osName?: string | null;
            /**
             * Signedinat
             * Format: date-time
             */
            signedInAt: string;
        };
        /** ActiveSessionsResponse */
        ActiveSessionsResponse: {
            /** Sessions */
            sessions: components["schemas"]["ActiveSession"][];
        };
        /**
         * ActivityLogCleanupStatus
         * @description When old activity was last removed, by IT or by the scheduled cleanup.
         */
        ActivityLogCleanupStatus: {
            /** Deletedcount */
            deletedCount?: number | null;
            /** Lastrunat */
            lastRunAt?: string | null;
            /** Retentiondays */
            retentionDays: number;
        };
        /** ActivityLogPurgeResponse */
        ActivityLogPurgeResponse: {
            /** Deletedcount */
            deletedCount: number;
            /** Retentiondays */
            retentionDays: number;
        };
        /** ActivityLogSummary */
        ActivityLogSummary: {
            /** Action */
            action: string;
            /** Actor */
            actor: string;
            /**
             * Actorrole
             * @enum {string}
             */
            actorRole: "Admin" | "IT Personnel" | "LGU Staff" | "Enterprise Account" | "System";
            /**
             * Group
             * @enum {string}
             */
            group: "Login & Security" | "Accounts" | "Enterprises" | "Reports" | "Requests" | "Monitoring" | "Settings & Maintenance";
            /** Id */
            id: string;
            /** Itdetail */
            itDetail?: string | null;
            /** Metadata */
            metadata?: {
                [key: string]: string | number | boolean | null;
            } | null;
            /**
             * Severity
             * @enum {string}
             */
            severity: "Info" | "Warning" | "Critical" | "Success";
            /** Sourceid */
            sourceId?: string | null;
            /** Summary */
            summary: string;
            /** Target */
            target: string;
            technical?: components["schemas"]["ActivityLogTechnical"] | null;
            /**
             * Timestamp
             * Format: date-time
             */
            timestamp: string;
        };
        /**
         * ActivityLogTechnical
         * @description Where an activity came from, recorded during the HTTP request. For IT only.
         */
        ActivityLogTechnical: {
            /** Ipaddress */
            ipAddress?: string | null;
            /** Sessionid */
            sessionId?: string | null;
            /** Useragent */
            userAgent?: string | null;
        };
        /**
         * AssistantAction
         * @description A page the answer points to. The portal turns the target into a link.
         */
        AssistantAction: {
            /** Enterpriseid */
            enterpriseId?: string | null;
            /** Label */
            label: string;
            /** Month */
            month?: string | null;
            /**
             * Target
             * @enum {string}
             */
            target: "dashboard" | "reports" | "enterprise" | "requests";
        };
        /**
         * AssistantContext
         * @description What the Admin is looking at, so a question that names no period or place follows it.
         */
        AssistantContext: {
            /**
             * End
             * @description The page's last day, Philippine time.
             */
            end?: string | null;
            /**
             * Enterpriseid
             * @description The establishment on screen.
             */
            enterpriseId?: string | null;
            /**
             * Month
             * @description The reporting month the page shows, as YYYY-MM.
             */
            month?: string | null;
            /**
             * Page
             * @default other
             * @enum {string}
             */
            page: "dashboard" | "reports" | "enterprise" | "other";
            /**
             * Start
             * @description The page's first day, Philippine time.
             */
            start?: string | null;
        };
        /** AssistantQuestion */
        AssistantQuestion: {
            context?: components["schemas"]["AssistantContext"];
            /**
             * Language
             * @default auto
             * @enum {string}
             */
            language: "auto" | "en" | "tl";
            /** Question */
            question: string;
        };
        /** AssistantReply */
        AssistantReply: {
            /** Actions */
            actions?: components["schemas"]["AssistantAction"][];
            /**
             * Basis
             * @description Which period and time the answer is based on.
             */
            basis?: string | null;
            /**
             * Details
             * @description Supporting facts.
             */
            details?: string[];
            /**
             * Intent
             * @enum {string}
             */
            intent: "live" | "visitors" | "ranking" | "compare" | "peak" | "alerts" | "cameras" | "reports" | "requests" | "enterprise" | "help" | "greeting" | "unknown";
            /**
             * Language
             * @enum {string}
             */
            language: "en" | "tl";
            /**
             * Notes
             * @description Caveats about missing, partial or uncovered data.
             */
            notes?: string[];
            /**
             * Suggestions
             * @description Questions to try, for replies that could not answer.
             */
            suggestions?: string[];
            table?: components["schemas"]["AssistantTable"] | null;
            /**
             * Text
             * @description The answer, in one or two sentences.
             */
            text: string;
        };
        /** AssistantSuggestions */
        AssistantSuggestions: {
            /** En */
            en: string[];
            /** Tl */
            tl: string[];
        };
        /** AssistantTable */
        AssistantTable: {
            /** Columns */
            columns: string[];
            /** Rows */
            rows: string[][];
        };
        /** AttractionClassification */
        AttractionClassification: {
            /** Category */
            category: string;
            /** Code */
            code: string;
            /** Ntdpcode */
            ntdpCode: string;
            /** Portfoliocategory */
            portfolioCategory: string;
            /** Type */
            type: string;
            /** Typecode */
            typeCode: string;
        };
        /** AuthUser */
        AuthUser: {
            /** Address */
            address?: string | null;
            attraction?: components["schemas"]["AttractionClassification"] | null;
            /** Attractiondescription */
            attractionDescription?: string | null;
            /** Barangay */
            barangay?: string | null;
            /**
             * Buildingcapacity
             * @default 100
             */
            buildingCapacity: number;
            /** Category */
            category?: string | null;
            /** Displayimagedataurl */
            displayImageDataUrl?: string | null;
            /** Displayname */
            displayName: string;
            /** Email */
            email: string;
            /** Enterpriseid */
            enterpriseId?: string | null;
            /** Enterprisename */
            enterpriseName?: string | null;
            /** Firstname */
            firstName?: string | null;
            /** Id */
            id: string;
            /** Isactivated */
            isActivated?: boolean | null;
            /** Lastname */
            lastName?: string | null;
            /** Lastsigninat */
            lastSignInAt?: string | null;
            /** Managername */
            managerName?: string | null;
            openingHours?: components["schemas"]["OpeningHours"] | null;
            /** Phone */
            phone?: string | null;
            /** Role */
            role: string;
            /** Status */
            status?: string | null;
            /** Title */
            title: string;
            /** Twofactorenabled */
            twoFactorEnabled?: boolean | null;
        };
        /** BuildingCapacityUpdate */
        BuildingCapacityUpdate: {
            /** Buildingcapacity */
            buildingCapacity: number;
        };
        /** BusinessEmailChangeRequest */
        BusinessEmailChangeRequest: {
            /**
             * Email
             * Format: email
             */
            email: string;
        };
        /** CameraDayStrip */
        CameraDayStrip: {
            /** Brand */
            brand?: string | null;
            /** Dropcount */
            dropCount: number;
            /** Id */
            id: string;
            /** Name */
            name: string;
            /** Note */
            note: string;
            /** Slots */
            slots: components["schemas"]["CameraHourSlot"][];
        };
        /** CameraHealth */
        CameraHealth: {
            /** Brand */
            brand?: string | null;
            /** Id */
            id: string;
            /** Name */
            name: string;
            /** Note */
            note?: string | null;
            /** Since */
            since?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "counting" | "not_counting" | "starting" | "stopped";
        };
        /** CameraHourSlot */
        CameraHourSlot: {
            /** Hour */
            hour: number;
            /**
             * State
             * @enum {string}
             */
            state: "counting" | "gaps" | "down" | "closed" | "future";
        };
        /** ClosureCreate */
        ClosureCreate: {
            /**
             * Enddate
             * Format: date
             */
            endDate: string;
            /** Reason */
            reason?: string | null;
            /**
             * Startdate
             * Format: date
             */
            startDate: string;
        };
        /** ClosureSummary */
        ClosureSummary: {
            /** Createdby */
            createdBy: string;
            /**
             * Enddate
             * Format: date
             */
            endDate: string;
            /** Id */
            id: string;
            /** Reason */
            reason?: string | null;
            /**
             * Startdate
             * Format: date
             */
            startDate: string;
        };
        /** ContactNumberChangeRequest */
        ContactNumberChangeRequest: {
            /** Phone */
            phone: string;
        };
        /** DayHours */
        DayHours: {
            /**
             * Day
             * @enum {string}
             */
            day: "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
            /**
             * Mode
             * @enum {string}
             */
            mode: "closed" | "open24h" | "hours";
            /** Periods */
            periods?: components["schemas"]["OpeningPeriod"][];
        };
        /**
         * DesktopAppSummary
         * @description Which desktop app build sent the check-in, and on which computer.
         */
        DesktopAppSummary: {
            /** Computername */
            computerName?: string | null;
            /** Version */
            version: string;
        };
        /** DesktopBackup */
        DesktopBackup: {
            /** Baserevision */
            baseRevision?: number | null;
            /** Cameras */
            cameras?: components["schemas"]["DesktopBackupCamera"][];
            /**
             * Capturedat
             * Format: date-time
             */
            capturedAt: string;
            /** Days */
            days?: components["schemas"]["DesktopBackupDay"][];
            /** Deviceid */
            deviceId?: string | null;
            doorwayCheckpoint?: components["schemas"]["DesktopBackupDoorwayCheckpoint"] | null;
            /** Drafts */
            drafts?: components["schemas"]["DesktopBackupDraft"][];
            /** Enterpriseid */
            enterpriseId: string;
            /**
             * Receivedat
             * Format: date-time
             */
            receivedAt: string;
            /** Revision */
            revision: number;
            /**
             * Schemaversion
             * @enum {integer}
             */
            schemaVersion: 1 | 2;
            /** Submissions */
            submissions?: components["schemas"]["DesktopBackupSubmission"][];
        };
        /**
         * DesktopBackupCamera
         * @description The camera settings allowed to leave the desktop.
         *
         *     Usernames, passwords, and stream-address parts that could hold a secret are
         *     not fields here, so a backup carrying them is refused rather than stored.
         */
        DesktopBackupCamera: {
            /**
             * Camerabrand
             * @default tapo
             * @enum {string}
             */
            cameraBrand: "tapo" | "tenda" | "dahua" | "custom";
            /**
             * Camerahost
             * Format: ipv4
             */
            cameraHost: string;
            /** Confidence */
            confidence: number;
            config: components["schemas"]["DesktopBackupCameraConfig"];
            /** Connectionprofile */
            connectionProfile?: ("channel" | "channel_ampersand" | "profile" | "h264" | "manual") | null;
            /** Id */
            id: number;
            /** Name */
            name: string;
            /**
             * Processingprofile
             * @enum {string}
             */
            processingProfile: "auto" | "compatibility" | "balanced" | "high_accuracy" | "emergency";
            /** Reidmode */
            reidMode?: ("auto" | "off" | "fast" | "quality") | null;
            /** Rtsp */
            rtsp: string;
            /** Rtspstream */
            rtspStream?: ("stream1" | "stream2") | null;
            /** Trackingconfidence */
            trackingConfidence?: number | null;
            /** Uniquecountingmode */
            uniqueCountingMode?: ("entry_only" | "estimated_reid") | null;
            /**
             * Zone
             * @default
             */
            zone: string;
        };
        /** DesktopBackupCameraConfig */
        DesktopBackupCameraConfig: {
            /** Reverse */
            reverse?: boolean | null;
            roi?: components["schemas"]["DesktopBackupRegion"] | null;
            /** Tripwire */
            tripwire?: number | null;
            tripwires?: components["schemas"]["DesktopBackupTripwires"] | null;
        };
        /** DesktopBackupCameraTotal */
        DesktopBackupCameraTotal: {
            /** Cameraid */
            cameraId?: number | null;
            /** Cameraname */
            cameraName?: string | null;
            /** Entries */
            entries: number;
            /** Exits */
            exits: number;
            /** Peakoccupancy */
            peakOccupancy: number;
            /** Uniquecount */
            uniqueCount: number;
        };
        /**
         * DesktopBackupDay
         * @description One day's totals from the desktop's daily summary, as the desktop computed them.
         */
        DesktopBackupDay: {
            /**
             * Businessdate
             * Format: date
             */
            businessDate: string;
            /** Finalized */
            finalized: boolean;
            /** Metrics */
            metrics: {
                [key: string]: unknown;
            };
        };
        /**
         * DesktopBackupDoorwayCheckpoint
         * @description Shared Entry / Exit balance and inclusive event-time cutoff for a Manila business day.
         */
        DesktopBackupDoorwayCheckpoint: {
            /** Balance */
            balance: number;
            /**
             * Businessdate
             * Format: date
             */
            businessDate: string;
            /**
             * Throughat
             * Format: date-time
             */
            throughAt: string;
            /**
             * Version
             * @constant
             */
            version: 1;
        };
        /** DesktopBackupDraft */
        DesktopBackupDraft: {
            /** Draftkey */
            draftKey: string;
            /** Payload */
            payload: {
                [key: string]: unknown;
            };
            /** Period */
            period: string;
            /** Reportid */
            reportId?: string | null;
            /**
             * Updatedat
             * Format: date-time
             */
            updatedAt: string;
        };
        /**
         * DesktopBackupDrawnSignature
         * @description A pending report's signature drawn in TANAW, as the strokes in its box.
         */
        DesktopBackupDrawnSignature: {
            /** Height */
            height: number;
            /**
             * Kind
             * @default drawn
             * @constant
             */
            kind: "drawn";
            /** Strokes */
            strokes: [
                number,
                number
            ][][];
            /** Width */
            width: number;
        };
        /**
         * DesktopBackupImageSignature
         * @description A pending report's uploaded signature: the transparent PNG of its ink, base64 encoded.
         *     The upload checks the image itself when the restored report is sent.
         */
        DesktopBackupImageSignature: {
            /** Data */
            data: string;
            /** Height */
            height: number;
            /**
             * Kind
             * @constant
             */
            kind: "image";
            /**
             * Mediatype
             * @constant
             */
            mediaType: "image/png";
            /** Width */
            width: number;
        };
        /** DesktopBackupPoint */
        DesktopBackupPoint: {
            /** X */
            x: number;
            /** Y */
            y: number;
        };
        /** DesktopBackupRegion */
        DesktopBackupRegion: {
            /** Height */
            height: number;
            /** Left */
            left: number;
            /** Top */
            top: number;
            /** Width */
            width: number;
        };
        /**
         * DesktopBackupSubmission
         * @description A submitted report still waiting to reach the server, kept with its original IDs.
         *
         *     Restoring it with the same ``submissionId`` keeps the eventual upload idempotent.
         */
        DesktopBackupSubmission: {
            /** Camerabreakdown */
            cameraBreakdown?: components["schemas"]["DesktopBackupCameraTotal"][];
            /** Entries */
            entries?: number | null;
            /** Exits */
            exits?: number | null;
            /** Notes */
            notes?: string | null;
            /** Payload */
            payload: {
                [key: string]: unknown;
            };
            /** Peakoccupancy */
            peakOccupancy?: number | null;
            /** Period */
            period: string;
            /** Reportid */
            reportId: string;
            /** Submissionid */
            submissionId: string;
            /**
             * Submittedat
             * Format: date-time
             */
            submittedAt: string;
            /** Submittedbyfirstname */
            submittedByFirstName?: string | null;
            /** Submittedbylastname */
            submittedByLastName?: string | null;
            /** Submittedbyname */
            submittedByName?: string | null;
            /** Submittedbyposition */
            submittedByPosition?: string | null;
            /**
             * Uniquecount
             * @default 0
             */
            uniqueCount: number;
            verification?: components["schemas"]["DesktopBackupVerification"] | null;
        };
        /** DesktopBackupSummary */
        DesktopBackupSummary: {
            /** Cameras */
            cameras: number;
            /**
             * Capturedat
             * Format: date-time
             */
            capturedAt: string;
            /** Days */
            days: number;
            /** Deviceid */
            deviceId?: string | null;
            /** Drafts */
            drafts: number;
            /**
             * Receivedat
             * Format: date-time
             */
            receivedAt: string;
            /** Revision */
            revision: number;
            /** Submissions */
            submissions: number;
        };
        /** DesktopBackupTripwire */
        DesktopBackupTripwire: {
            /** Curve */
            curve?: ("linear" | "smooth") | null;
            end: components["schemas"]["DesktopBackupPoint"];
            /** Points */
            points?: components["schemas"]["DesktopBackupPoint"][] | null;
            /** Sampledpoints */
            sampledPoints?: components["schemas"]["DesktopBackupPoint"][] | null;
            start: components["schemas"]["DesktopBackupPoint"];
        };
        /** DesktopBackupTripwires */
        DesktopBackupTripwires: {
            entry: components["schemas"]["DesktopBackupTripwire"];
            exit: components["schemas"]["DesktopBackupTripwire"];
        };
        /** DesktopBackupUpload */
        DesktopBackupUpload: {
            /** Baserevision */
            baseRevision: number | null;
            /** Cameras */
            cameras?: components["schemas"]["DesktopBackupCamera"][];
            /**
             * Capturedat
             * Format: date-time
             */
            capturedAt: string;
            /** Days */
            days?: components["schemas"]["DesktopBackupDay"][];
            /** Deviceid */
            deviceId?: string | null;
            doorwayCheckpoint?: components["schemas"]["DesktopBackupDoorwayCheckpoint"] | null;
            /** Drafts */
            drafts?: components["schemas"]["DesktopBackupDraft"][];
            /**
             * Schemaversion
             * @constant
             */
            schemaVersion: 2;
            /** Submissions */
            submissions?: components["schemas"]["DesktopBackupSubmission"][];
        };
        /**
         * DesktopBackupVerification
         * @description The declaration a pending report's sender acknowledged, with their signature, so the
         *     restored report uploads exactly as it was signed.
         */
        DesktopBackupVerification: {
            /** Declarationaccepted */
            declarationAccepted: boolean;
            /** Declarationversion */
            declarationVersion: string;
            /** Signature */
            signature: components["schemas"]["DesktopBackupDrawnSignature"] | components["schemas"]["DesktopBackupImageSignature"];
        };
        /** DesktopCameraMonitoringItem */
        DesktopCameraMonitoringItem: {
            /** Brand */
            brand?: string | null;
            /** Cameraid */
            cameraId: number;
            /** Cameraname */
            cameraName: string;
            /** Error */
            error?: string | null;
            /**
             * Running
             * @default false
             */
            running: boolean;
            /**
             * Status
             * @enum {string}
             */
            status: "stopped" | "starting" | "running" | "error";
        };
        /** DesktopCameraMonitoringSummary */
        DesktopCameraMonitoringSummary: {
            /**
             * Activecameracount
             * @default 0
             */
            activeCameraCount: number;
            /** Cameras */
            cameras?: components["schemas"]["DesktopCameraMonitoringItem"][];
            /**
             * Configuredcameracount
             * @default 0
             */
            configuredCameraCount: number;
            /**
             * Errorcameracount
             * @default 0
             */
            errorCameraCount: number;
            /**
             * Healthycameracount
             * @default 0
             */
            healthyCameraCount: number;
            /**
             * Startingcameracount
             * @default 0
             */
            startingCameraCount: number;
            /**
             * Status
             * @default not_configured
             * @enum {string}
             */
            status: "not_configured" | "stopped" | "partial" | "running" | "error";
            /**
             * Stoppedcameracount
             * @default 0
             */
            stoppedCameraCount: number;
        };
        /**
         * DesktopConnectionGap
         * @description A period the desktop app could not reach TANAW, reported once it reconnects.
         */
        DesktopConnectionGap: {
            /** Apprunning */
            appRunning: boolean;
            /**
             * Endedat
             * Format: date-time
             */
            endedAt: string;
            /**
             * Startedat
             * Format: date-time
             */
            startedAt: string;
        };
        /**
         * DesktopEvent
         * @description Something the enterprise changed in the desktop app, recorded in Activity.
         */
        DesktopEvent: {
            /** Cameraname */
            cameraName?: string | null;
            /** Detail */
            detail?: string | null;
            /**
             * Type
             * @enum {string}
             */
            type: "camera_added" | "camera_removed" | "camera_changed" | "counting_area_changed" | "local_data_reset";
        };
        /** DesktopHealthSummary */
        DesktopHealthSummary: {
            /** Analyticsfps */
            analyticsFps?: number | null;
            /** Detectorp50Ms */
            detectorP50Ms?: number | null;
            /** Detectorp95Ms */
            detectorP95Ms?: number | null;
            /**
             * Modelready
             * @default false
             */
            modelReady: boolean;
            /** Processingframeagems */
            processingFrameAgeMs?: number | null;
            /**
             * Processingframesskipped
             * @default 0
             */
            processingFramesSkipped: number;
            /** Processingprofile */
            processingProfile?: string | null;
            /**
             * Qualityreidqueuedepth
             * @default 0
             */
            qualityReidQueueDepth: number;
            /**
             * Qualityreidready
             * @default false
             */
            qualityReidReady: boolean;
            /**
             * Reidqueuedepth
             * @default 0
             */
            reidQueueDepth: number;
            /**
             * Reidready
             * @default false
             */
            reidReady: boolean;
        };
        /** DesktopMetricsSummary */
        DesktopMetricsSummary: {
            /**
             * Confirmeduniquecount
             * @default 0
             */
            confirmedUniqueCount: number;
            /** Currentoccupancy */
            currentOccupancy?: number | null;
            /**
             * Degradeduniquecount
             * @default 0
             */
            degradedUniqueCount: number;
            /** Entries */
            entries?: number | null;
            /** Exits */
            exits?: number | null;
            /** Firsteventat */
            firstEventAt?: string | null;
            /** Lasteventat */
            lastEventAt?: string | null;
            /** Peakoccupancy */
            peakOccupancy?: number | null;
            /**
             * Totalevents
             * @default 0
             */
            totalEvents: number;
            /** Uniquecount */
            uniqueCount?: number | null;
            /**
             * Unsubmittedevents
             * @default 0
             */
            unsubmittedEvents: number;
            /**
             * Unsyncedevents
             * @default 0
             */
            unsyncedEvents: number;
        };
        /** DesktopReportSubmissionIngest */
        DesktopReportSubmissionIngest: {
            /** @description The declaration of verification the submitter acknowledged. */
            declaration: components["schemas"]["ReportDeclarationIngest"];
            /** Entries */
            entries: number | null;
            /** Exits */
            exits: number | null;
            /** Notes */
            notes?: string | null;
            /**
             * Payload
             * @description Frozen establishment counting snapshot, matching metrics, and demographic allocation.
             */
            payload: {
                [key: string]: unknown;
            };
            /** Peakoccupancy */
            peakOccupancy: number | null;
            /** Period */
            period: string;
            /** Reportid */
            reportId: string;
            /**
             * Signature
             * @description The submitter's signature acknowledging the declaration: drawn in the send dialog, or an uploaded image of it.
             */
            signature: components["schemas"]["ReportDrawnSignatureIngest"] | components["schemas"]["ReportImageSignatureIngest"];
            /**
             * Submissionid
             * Format: uuid
             */
            submissionId: string;
            /**
             * Submittedat
             * Format: date-time
             */
            submittedAt: string;
            /** @description The person responsible for the report. The sending account is taken from the session, not from this field. */
            submittedBy: components["schemas"]["ReportSubmitterIngest"];
            /** Syncstatus */
            syncStatus?: string | null;
            /** Uniquecount */
            uniqueCount: number;
        };
        /** DesktopSessionSummary */
        DesktopSessionSummary: {
            /** Cameraid */
            cameraId?: number | string | null;
            /** Cameraname */
            cameraName?: string | null;
            /** Error */
            error?: string | null;
            /**
             * Running
             * @default false
             */
            running: boolean;
            /**
             * Status
             * @default unknown
             */
            status: string;
            /** Updatedat */
            updatedAt?: string | null;
        };
        /** DesktopTelemetryIngest */
        DesktopTelemetryIngest: {
            app?: components["schemas"]["DesktopAppSummary"] | null;
            /** Capturedat */
            capturedAt?: string | null;
            /** Deviceid */
            deviceId?: string | null;
            health?: components["schemas"]["DesktopHealthSummary"];
            metrics: components["schemas"]["DesktopMetricsSummary"];
            monitoring?: components["schemas"]["DesktopCameraMonitoringSummary"];
            /** Payload */
            payload?: {
                [key: string]: unknown;
            } | null;
            session?: components["schemas"]["DesktopSessionSummary"];
        };
        /** EmailDeliverySummary */
        EmailDeliverySummary: {
            /** Acceptedat */
            acceptedAt: string | null;
            /** Accountid */
            accountId?: string | null;
            /** Attemptcount */
            attemptCount: number;
            /** Canretry */
            canRetry: boolean;
            /**
             * Createdat
             * Format: date-time
             */
            createdAt: string;
            /** Errorcode */
            errorCode: string | null;
            /** Failurereason */
            failureReason: string | null;
            /** Id */
            id: string;
            /** Manualretrycount */
            manualRetryCount: number;
            /** Maxattempts */
            maxAttempts: number;
            /** Nextattemptat */
            nextAttemptAt: string | null;
            /** Outcomeuncertain */
            outcomeUncertain: boolean;
            /** Provider */
            provider: string;
            /** Providermessageid */
            providerMessageId: string | null;
            /** Purpose */
            purpose: string;
            /** Recipient */
            recipient: string;
            /** Recipientname */
            recipientName?: string | null;
            /** Recipientrole */
            recipientRole?: string | null;
            /** Status */
            status: string;
        };
        /** EnterpriseAccountCreate */
        EnterpriseAccountCreate: {
            /** Address */
            address: string;
            /**
             * Attractioncode
             * @description Three-digit DOT attraction code from the April 2021 Annex B catalog.
             */
            attractionCode: string;
            /** Attractiondescription */
            attractionDescription?: string | null;
            /** Barangay */
            barangay: string;
            /**
             * Buildingcapacity
             * @default 100
             */
            buildingCapacity: number;
            /** Contactnumber */
            contactNumber?: string | null;
            /**
             * Email
             * Format: email
             */
            email: string;
            /** Enterpriseid */
            enterpriseId?: string | null;
            /** Enterprisename */
            enterpriseName: string;
            /** Latitude */
            latitude: number;
            /** Longitude */
            longitude: number;
            /** Managername */
            managerName: string;
            openingHours?: components["schemas"]["OpeningHours"];
        };
        /** EnterpriseAccountUpdate */
        EnterpriseAccountUpdate: {
            /** Address */
            address: string;
            /**
             * Attractioncode
             * @description Three-digit DOT attraction code from the April 2021 Annex B catalog.
             */
            attractionCode: string;
            /** Attractiondescription */
            attractionDescription?: string | null;
            /** Barangay */
            barangay: string;
            /**
             * Buildingcapacity
             * @default 100
             */
            buildingCapacity: number;
            /** Contactnumber */
            contactNumber?: string | null;
            /**
             * Email
             * Format: email
             */
            email: string;
            /** Enterprisename */
            enterpriseName: string;
            /** Latitude */
            latitude?: number | null;
            /** Longitude */
            longitude?: number | null;
            /** Managername */
            managerName: string;
            openingHours?: components["schemas"]["OpeningHours"] | null;
        };
        /** EnterpriseAppHealth */
        EnterpriseAppHealth: {
            /** Computername */
            computerName?: string | null;
            /** Lastdataat */
            lastDataAt?: string | null;
            /** Latestversion */
            latestVersion?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "online" | "delayed" | "offline" | "not_set_up";
            /** Version */
            version?: string | null;
        };
        /** EnterpriseCameraHealth */
        EnterpriseCameraHealth: {
            /** Counting */
            counting: number;
            /** List */
            list?: components["schemas"]["CameraHealth"][];
            /** Total */
            total: number;
        };
        /**
         * EnterpriseHealthSummary
         * @description How one enterprise's desktop app and cameras are doing, for IT.
         */
        EnterpriseHealthSummary: {
            /** Accountid */
            accountId: string;
            /**
             * Accountstate
             * @enum {string}
             */
            accountState: "active" | "invited" | "expired" | "deactivated";
            app: components["schemas"]["EnterpriseAppHealth"];
            /** Barangay */
            barangay?: string | null;
            cameras: components["schemas"]["EnterpriseCameraHealth"];
            /** Category */
            category: string;
            /** Closedreason */
            closedReason?: string | null;
            /** Enterpriseid */
            enterpriseId: string;
            /** Name */
            name: string;
            /** Opennow */
            openNow?: boolean | null;
        };
        /**
         * EnterpriseHealthToday
         * @description Each camera's day so far, one slot per hour of the opening window (Philippine time).
         */
        EnterpriseHealthToday: {
            /** Cameras */
            cameras: components["schemas"]["CameraDayStrip"][];
            /**
             * Date
             * Format: date
             */
            date: string;
            /** Hours */
            hours: number[];
            /**
             * Openfrom
             * @description HH:MM, or null when closed all day.
             */
            openFrom?: string | null;
            /**
             * Opento
             * @description HH:MM, or null when closed all day.
             */
            openTo?: string | null;
        };
        /** EnterpriseLocationSuggestion */
        EnterpriseLocationSuggestion: {
            /** Addressline */
            addressLine: string;
            /** Barangay */
            barangay?: string | null;
            /** Formattedaddress */
            formattedAddress: string;
            /** Latitude */
            latitude: number;
            /** Longitude */
            longitude: number;
            /** Name */
            name: string;
            /** Placeid */
            placeId: string;
        };
        /** EnterpriseNameChangeRequest */
        EnterpriseNameChangeRequest: {
            /** Enterprisename */
            enterpriseName: string;
        };
        /** EnterpriseNotificationCreate */
        EnterpriseNotificationCreate: {
            /** Enterpriseid */
            enterpriseId: string;
            /** Message */
            message: string;
            /** Severity */
            severity?: ("Info" | "Warning" | "Critical" | "Success") | null;
            /** Sourceid */
            sourceId?: string | null;
            /** Sourcetype */
            sourceType?: string | null;
            /** Targetid */
            targetId?: string | null;
            /** Targetperiod */
            targetPeriod?: string | null;
            /** Title */
            title: string;
            /** Type */
            type?: string | null;
        };
        /**
         * FinalReportCreate
         * @description Consolidates a month's accepted reports. With no consolidated report for the month yet, this
         *     creates one; with a Draft, it adds the given reports to it. The result is Finalized when every
         *     expected enterprise's report is included, and a Draft otherwise.
         */
        FinalReportCreate: {
            /**
             * Period
             * @description The reporting month, for example October 2026. Required when reportIds is empty, to finalize a month's draft that has nothing new to add.
             */
            period?: string | null;
            /** Preparedby */
            preparedBy: string;
            /**
             * Reportids
             * @description Accepted (Ready to Consolidate) reports to include; may be empty with period.
             */
            reportIds?: string[];
        };
        /** FinalReportSourceSummary */
        FinalReportSourceSummary: {
            /** Attractioncode */
            attractionCode: string;
            /** Code */
            code: string;
            /** Counting */
            counting?: {
                [key: string]: unknown;
            } | null;
            demographics?: components["schemas"]["ReportDemographicsSummary"] | null;
            /** Enterprise */
            enterprise: string;
            /** Enterpriseprofileid */
            enterpriseProfileId: string;
            /** Entry */
            entry: number | null;
            /** Exit */
            exit: number | null;
            /** Id */
            id: string;
            /** @description The person the source report names as responsible; null when not recorded. */
            submittedBy?: components["schemas"]["ReportSubmitter"] | null;
            /** @description The account that sent the source report; null when not recorded. */
            submittedByAccount?: components["schemas"]["ReportSubmitterAccount"] | null;
            /** Unique */
            unique: number;
        };
        /** FinalReportStatusUpdate */
        FinalReportStatusUpdate: {
            /**
             * Status
             * @enum {string}
             */
            status: "Draft" | "Finalized" | "Archived";
        };
        /** FinalReportSummary */
        FinalReportSummary: {
            /** Archivedfromstatus */
            archivedFromStatus?: ("Draft" | "Finalized") | null;
            /**
             * Enterprisecount
             * @description Enterprises whose reports are included.
             */
            enterpriseCount: number;
            /**
             * Enterprisetotal
             * @description Enterprises expected to report for the month when the report was last generated: the active enterprises plus any other enterprise that sent a report for the month.
             */
            enterpriseTotal: number;
            /**
             * Generatedat
             * Format: date-time
             * @description When the report was first generated.
             */
            generatedAt: string;
            /** Generatedon */
            generatedOn: string;
            /** Id */
            id: string;
            /** Period */
            period: string;
            /** Preparedby */
            preparedBy: string;
            /** Preparedrole */
            preparedRole: string;
            /** Sources */
            sources: components["schemas"]["FinalReportSourceSummary"][];
            /**
             * Status
             * @description Draft while some enterprises have not sent their report or some sent reports await review; Finalized once every expected enterprise's report is included.
             * @enum {string}
             */
            status: "Draft" | "Finalized" | "Archived";
            /** Title */
            title: string;
            /** Totalentry */
            totalEntry: number | null;
            /** Totalexit */
            totalExit: number | null;
            /** Totalunique */
            totalUnique: number;
            /**
             * Updatedat
             * Format: date-time
             * @description When the report last changed: reports added to a draft, finalized or archived.
             */
            updatedAt: string;
        };
        /** ForgotPasswordRequest */
        ForgotPasswordRequest: {
            /**
             * Email
             * Format: email
             */
            email: string;
        };
        /** ForgotPasswordRequestResponse */
        ForgotPasswordRequestResponse: {
            /** Challengeid */
            challengeId: string;
            /** Expiresinminutes */
            expiresInMinutes: number;
            /** Message */
            message: string;
            /** Resendavailableinseconds */
            resendAvailableInSeconds: number;
        };
        /** ForgotPasswordResetRequest */
        ForgotPasswordResetRequest: {
            /** Challengeid */
            challengeId: string;
            /** Newpassword */
            newPassword: string;
            /** Resettoken */
            resetToken: string;
        };
        /** ForgotPasswordVerifyRequest */
        ForgotPasswordVerifyRequest: {
            /** Challengeid */
            challengeId: string;
            /** Code */
            code: string;
        };
        /** ForgotPasswordVerifyResponse */
        ForgotPasswordVerifyResponse: {
            /** Resettoken */
            resetToken: string;
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /**
         * IntakeReportMonth
         * @description A reporting month that has at least one enterprise report, for month pickers.
         */
        IntakeReportMonth: {
            /**
             * Month
             * @description The same month as YYYY-MM.
             */
            month: string;
            /**
             * Period
             * @description The reporting month as reports name it, for example October 2026.
             */
            period: string;
            /**
             * Reportcount
             * @description Reports sent for the month, resubmissions included.
             */
            reportCount: number;
        };
        /** IntakeReportSummary */
        IntakeReportSummary: {
            attraction: components["schemas"]["AttractionClassification"];
            /** Attractiondescription */
            attractionDescription?: string | null;
            /** Barangay */
            barangay: string;
            /** Category */
            category: string;
            /** Code */
            code: string;
            /** @description Who consolidated the report and when; null until consolidated, and for reports consolidated before TANAW recorded it. */
            consolidatedBy?: components["schemas"]["ReportStaffAction"] | null;
            /** @description The acknowledged declaration; null for reports sent before TANAW asked. */
            declaration?: components["schemas"]["ReportDeclarationSummary"] | null;
            demographics?: components["schemas"]["ReportDemographicsSummary"] | null;
            /** Enterprise */
            enterprise: string;
            /** Enterpriseid */
            enterpriseId: string;
            /**
             * Hassignature
             * @description Whether the report carries the submitter's signature.
             * @default false
             */
            hasSignature: boolean;
            /** Id */
            id: string;
            /** Metrics */
            metrics: {
                [key: string]: number | string | null;
            };
            /** Month */
            month: string;
            /** Notes */
            notes?: string | null;
            /** Payload */
            payload?: {
                [key: string]: unknown;
            } | null;
            /** Period */
            period: string;
            /**
             * Receivedat
             * @description When TANAW received the report, by the server's clock.
             */
            receivedAt?: string | null;
            /** Remarks */
            remarks?: string | null;
            /** @description Who accepted the report and when; null until accepted. */
            reviewedBy?: components["schemas"]["ReportStaffAction"] | null;
            /**
             * Status
             * @enum {string}
             */
            status: "Pending Review" | "Ready to Consolidate" | "Consolidated";
            /** Submitted */
            submitted: string;
            /**
             * Submittedat
             * Format: date-time
             */
            submittedAt: string;
            /** @description The person responsible for the report; null when none was recorded. */
            submittedBy?: components["schemas"]["ReportSubmitter"] | null;
            /** @description The account that sent the report; null when none was recorded. */
            submittedByAccount?: components["schemas"]["ReportSubmitterAccount"] | null;
        };
        /** LeadAdminNameUpdate */
        LeadAdminNameUpdate: {
            /** Managername */
            managerName: string;
        };
        /** LguAccountCreate */
        LguAccountCreate: {
            /**
             * Email
             * Format: email
             */
            email: string;
            /** Firstname */
            firstName: string;
            /** Lastname */
            lastName: string;
            /** Phone */
            phone?: string | null;
            /**
             * Role
             * @enum {string}
             */
            role: "admin" | "it" | "staff";
        };
        /** LguAccountUpdate */
        LguAccountUpdate: {
            /**
             * Email
             * Format: email
             */
            email: string;
            /** Firstname */
            firstName: string;
            /** Lastname */
            lastName: string;
            /** Phone */
            phone?: string | null;
            /**
             * Role
             * @enum {string}
             */
            role: "admin" | "it" | "staff";
        };
        /** LoginRequest */
        LoginRequest: {
            /**
             * Loginscope
             * @default web
             * @enum {string}
             */
            loginScope: "web" | "enterprise";
            /** Password */
            password: string;
            /**
             * Rememberme
             * @default false
             */
            rememberMe: boolean;
            /** Username */
            username: string;
        };
        /** LoginResponse */
        LoginResponse: {
            /** Token */
            token: string;
            user: components["schemas"]["AuthUser"];
        };
        /**
         * MaintenanceNoticePayload
         * @description The maintenance notice shown now, readable before sign-in; null fields when there is none.
         */
        MaintenanceNoticePayload: {
            /** Endsat */
            endsAt?: string | null;
            /** Message */
            message?: string | null;
            /** Startsat */
            startsAt?: string | null;
        };
        /** MapEnterpriseAlert */
        MapEnterpriseAlert: {
            /** Camera */
            camera?: string | null;
            /**
             * Startedat
             * Format: date-time
             */
            startedAt: string;
            /** Summary */
            summary: string;
            /**
             * Type
             * @enum {string}
             */
            type: "Busier Than Usual" | "Camera Not Counting";
        };
        /** MapEnterpriseSummary */
        MapEnterpriseSummary: {
            /** Alerts */
            alerts?: components["schemas"]["MapEnterpriseAlert"][];
            /** Barangay */
            barangay: string;
            /** Cameramonitoring */
            cameraMonitoring?: {
                [key: string]: unknown;
            } | null;
            /** Category */
            category: string;
            /** Closedreason */
            closedReason?: string | null;
            /** Contact */
            contact: string;
            /** Estimateduniquecount */
            estimatedUniqueCount?: number | null;
            /** Fulladdress */
            fullAddress: string;
            /** Gatewaystatus */
            gatewayStatus: string;
            /** Id */
            id: string;
            /** Lastsync */
            lastSync?: string | null;
            /** Lat */
            lat?: number | null;
            /** Lng */
            lng?: number | null;
            /** Monitoringstatus */
            monitoringStatus: string;
            /** Name */
            name: string;
            /** Occupancystatus */
            occupancyStatus: string;
            /** Offlinesince */
            offlineSince?: string | null;
            /** Opennow */
            openNow: boolean;
            /**
             * Pinstate
             * @enum {string}
             */
            pinState: "normal" | "busy" | "camera" | "offline" | "closed";
            /** Totalliveoccupancy */
            totalLiveOccupancy?: number | null;
        };
        /** NotificationReadUpdate */
        NotificationReadUpdate: {
            /**
             * Read
             * @default true
             */
            read: boolean;
        };
        /** OpeningHours */
        OpeningHours: {
            /** Days */
            days: components["schemas"]["DayHours"][];
        };
        /** OpeningPeriod */
        OpeningPeriod: {
            /** Close */
            close: string;
            /** Open */
            open: string;
        };
        /**
         * OperationalAlertSummary
         * @description A live alert, as the topbar alert icon, the map and the Alerts section show it.
         */
        OperationalAlertSummary: {
            /** Camera */
            camera?: string | null;
            /** Detail */
            detail?: string | null;
            /** Endedat */
            endedAt?: string | null;
            /** Enterpriseid */
            enterpriseId?: string | null;
            /** Enterprisename */
            enterpriseName?: string | null;
            /** Id */
            id: string;
            /**
             * Severity
             * @enum {string}
             */
            severity: "Warning" | "Critical";
            /**
             * Startedat
             * Format: date-time
             */
            startedAt: string;
            /**
             * Status
             * @enum {string}
             */
            status: "Pending" | "Active" | "Ended";
            /** Summary */
            summary: string;
            /**
             * Type
             * @enum {string}
             */
            type: "Busier Than Usual" | "Camera Not Counting";
        };
        /** OperationalSummary */
        OperationalSummary: {
            /** Activereports */
            activeReports: number;
            /** Delayedgateways */
            delayedGateways: number;
            /** Enterprisecount */
            enterpriseCount: number;
            /** Lastsyncat */
            lastSyncAt?: string | null;
            /** Offlinegateways */
            offlineGateways: number;
            /** Onlinegateways */
            onlineGateways: number;
            /** Pendingreports */
            pendingReports: number;
            /** Totalcurrentoccupancy */
            totalCurrentOccupancy: number;
            /** Totalentries */
            totalEntries: number | null;
            /** Totalexits */
            totalExits: number | null;
            /** Totaluniquecount */
            totalUniqueCount: number;
        };
        /** PasswordChangeRequest */
        PasswordChangeRequest: {
            /** Currentpassword */
            currentPassword: string;
            /** Newpassword */
            newPassword: string;
        };
        /** ProfileDisplayImageUpdate */
        ProfileDisplayImageUpdate: {
            /** Displayimagedataurl */
            displayImageDataUrl?: string | null;
        };
        /** ProfileUpdate */
        ProfileUpdate: {
            /** Address */
            address?: string | null;
            /** Displayimagedataurl */
            displayImageDataUrl?: string | null;
            /** Email */
            email: string;
            /** Enterprisename */
            enterpriseName?: string | null;
            /** Firstname */
            firstName?: string | null;
            /** Lastname */
            lastName?: string | null;
            /** Managername */
            managerName?: string | null;
            /** Phone */
            phone?: string | null;
        };
        /**
         * ReportDeclarationIngest
         * @description The declaration of verification the person sending the report acknowledged. TANAW stores
         *     its own wording of the version; the upload carries only the version and the acknowledgment.
         */
        ReportDeclarationIngest: {
            /**
             * Accepted
             * @description The person ticked the declaration. A report is refused without it.
             * @constant
             */
            accepted: true;
            /**
             * Version
             * @description The declaration version shown when the report was sent.
             * @enum {string}
             */
            version: "2026-12";
        };
        /** ReportDeclarationRecord */
        ReportDeclarationRecord: {
            /**
             * Acknowledgedat
             * Format: date-time
             * @description When TANAW received the signed report: the server's clock, not the desktop's.
             */
            acknowledgedAt: string;
            /**
             * Text
             * @description The declaration's wording, as TANAW asked for it.
             */
            text: string;
            /** Version */
            version: string;
        };
        /**
         * ReportDeclarationSummary
         * @description That the submitter acknowledged the declaration, and when TANAW recorded it.
         */
        ReportDeclarationSummary: {
            /**
             * Acknowledgedat
             * Format: date-time
             * @description When TANAW received the signed report: the server's clock, not the desktop's.
             */
            acknowledgedAt: string;
            /** Version */
            version: string;
        };
        /** ReportDemographicsSummary */
        ReportDemographicsSummary: {
            /** Foreignfemale */
            foreignFemale: number;
            /** Foreignmale */
            foreignMale: number;
            /** Otherprovfemale */
            otherProvFemale: number;
            /** Otherprovmale */
            otherProvMale: number;
            /**
             * Thiscityfemale
             * @description This City/Municipality share of thisProvFemale; null when not recorded.
             */
            thisCityFemale?: number | null;
            /**
             * Thiscitymale
             * @description This City/Municipality share of thisProvMale; null when not recorded.
             */
            thisCityMale?: number | null;
            /**
             * Thiscityunspecified
             * @description This City/Municipality share of thisProvUnspecified; null when not recorded.
             */
            thisCityUnspecified?: number | null;
            /** Thisprovfemale */
            thisProvFemale: number;
            /** Thisprovmale */
            thisProvMale: number;
            /**
             * Thisprovunspecified
             * @description This Province visitors whose sex was not recorded.
             * @default 0
             */
            thisProvUnspecified: number;
        };
        /** ReportDrawnSignatureIngest */
        ReportDrawnSignatureIngest: {
            /** Height */
            height: number;
            /**
             * Kind
             * @description Drawn in the send dialog.
             * @default drawn
             * @constant
             */
            kind: "drawn";
            /** Strokes */
            strokes: [
                number,
                number
            ][][];
            /** Width */
            width: number;
        };
        /**
         * ReportDrawnSignatureRecord
         * @description A signature drawn in TANAW, as the strokes in a box of width x height units. It
         *     acknowledges the declaration; it is not a cryptographic digital signature.
         */
        ReportDrawnSignatureRecord: {
            /**
             * Height
             * @description Height of the signature box, in the strokes' units.
             */
            height: number;
            /**
             * Kind
             * @description Drawn in the send dialog.
             * @default drawn
             * @constant
             */
            kind: "drawn";
            /**
             * Strokes
             * @description Each stroke is the pen's path from touch to lift, as [x, y] points.
             */
            strokes: [
                number,
                number
            ][][];
            /**
             * Width
             * @description Width of the signature box, in the strokes' units.
             */
            width: number;
        };
        /** ReportImageSignatureIngest */
        ReportImageSignatureIngest: {
            /** Data */
            data: string;
            /** Height */
            height: number;
            /**
             * Kind
             * @description Uploaded as an image of the signature.
             * @constant
             */
            kind: "image";
            /**
             * Mediatype
             * @description Always a PNG of the ink alone.
             * @constant
             */
            mediaType: "image/png";
            /** Width */
            width: number;
        };
        /**
         * ReportImageSignatureRecord
         * @description A signature the person uploaded as an image. The desktop app keeps only its ink, as a
         *     transparent PNG. Like a drawn one, it acknowledges the declaration; it is not a
         *     cryptographic digital signature.
         */
        ReportImageSignatureRecord: {
            /**
             * Data
             * @description The PNG, base64 encoded.
             */
            data: string;
            /**
             * Height
             * @description The image's height in pixels.
             */
            height: number;
            /**
             * Kind
             * @description Uploaded as an image of the signature.
             * @constant
             */
            kind: "image";
            /**
             * Mediatype
             * @description Always a PNG of the ink alone.
             * @constant
             */
            mediaType: "image/png";
            /**
             * Width
             * @description The image's width in pixels.
             */
            width: number;
        };
        /**
         * ReportStaffAction
         * @description An LGU decision on a report: who made it, from the signed-in account, and when.
         */
        ReportStaffAction: {
            /**
             * At
             * Format: date-time
             */
            at: string;
            /**
             * Name
             * @description The account's name when it acted.
             */
            name: string;
            /**
             * Role
             * @description LGU Staff or Admin.
             */
            role: string;
        };
        /** ReportStatusUpdate */
        ReportStatusUpdate: {
            /** Remarks */
            remarks?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "Pending Review" | "Ready to Consolidate" | "Consolidated";
        };
        /**
         * ReportSubmissionVerification
         * @description Everything an establishment provided to vouch for a report, with the LGU's decisions on it.
         *     Read only: nothing here can be changed once the report is sent.
         */
        ReportSubmissionVerification: {
            /** Code */
            code: string;
            consolidatedBy?: components["schemas"]["ReportStaffAction"] | null;
            declaration?: components["schemas"]["ReportDeclarationRecord"] | null;
            /** Enterprise */
            enterprise: string;
            /** Id */
            id: string;
            /** Notes */
            notes?: string | null;
            /** Period */
            period: string;
            /**
             * Receivedat
             * Format: date-time
             * @description When TANAW received it, by the server's clock.
             */
            receivedAt: string;
            /**
             * Recordintact
             * @description Whether the report, declaration and signature still match submissionSha256; null for reports sent before TANAW recorded one.
             */
            recordIntact?: boolean | null;
            reviewedBy?: components["schemas"]["ReportStaffAction"] | null;
            /** Signature */
            signature?: (components["schemas"]["ReportDrawnSignatureRecord"] | components["schemas"]["ReportImageSignatureRecord"]) | null;
            /**
             * Signaturesha256
             * @description SHA-256 of the stored signature, to detect later changes.
             */
            signatureSha256?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "Pending Review" | "Ready to Consolidate" | "Consolidated";
            /**
             * Submissionsha256
             * @description SHA-256 tying the declaration and signature to this exact report. An integrity fingerprint, not a digital signature.
             */
            submissionSha256?: string | null;
            /**
             * Submittedat
             * Format: date-time
             * @description When the desktop app recorded the report.
             */
            submittedAt: string;
            submittedBy?: components["schemas"]["ReportSubmitter"] | null;
            submittedByAccount?: components["schemas"]["ReportSubmitterAccount"] | null;
        };
        /**
         * ReportSubmitter
         * @description The person a report names as responsible for it.
         */
        ReportSubmitter: {
            /**
             * Firstname
             * @description First name; null for a report sent with one full name.
             */
            firstName?: string | null;
            /**
             * Lastname
             * @description Last name; null for a report sent with one full name.
             */
            lastName?: string | null;
            /**
             * Name
             * @description The full name as the report gives it, first name first.
             */
            name: string;
            /** Position */
            position?: string | null;
        };
        /**
         * ReportSubmitterAccount
         * @description The TANAW account that sent a report, as it was when the report arrived.
         */
        ReportSubmitterAccount: {
            /** Accountid */
            accountId: string;
            /** Email */
            email: string;
        };
        /**
         * ReportSubmitterIngest
         * @description The person the establishment names as responsible for the report.
         *
         *     The desktop sends the first and last name separately, and TANAW writes the full name from
         *     them, first name first, so what Staff read is exactly what was typed. An upload from a
         *     desktop that still sends one full name is accepted as it is.
         */
        ReportSubmitterIngest: {
            /**
             * Firstname
             * @description First name (given name) of the person responsible for the report.
             */
            firstName?: string | null;
            /**
             * Lastname
             * @description Last name (surname) of the person responsible for the report.
             */
            lastName?: string | null;
            /**
             * Name
             * @description Full name of the person responsible for the report; trimmed, not blank. Written by TANAW from firstName and lastName when they are sent.
             */
            name: string;
            /**
             * Position
             * @description Their position at the establishment, for example Front desk officer.
             */
            position?: string | null;
        };
        /** RequestAttachmentCreate */
        RequestAttachmentCreate: {
            /** Dataurl */
            dataUrl: string;
            /** Filename */
            fileName: string;
            /**
             * Mediatype
             * @enum {string}
             */
            mediaType: "image/png" | "image/jpeg" | "image/webp";
            /** Sizebytes */
            sizeBytes: number;
        };
        /** RequestAttachmentMetadata */
        RequestAttachmentMetadata: {
            /** Filename */
            fileName: string;
            /** Id */
            id: string;
            /**
             * Mediatype
             * @enum {string}
             */
            mediaType: "image/png" | "image/jpeg" | "image/webp";
            /** Sizebytes */
            sizeBytes: number;
            /** Url */
            url: string;
        };
        /** RequestCreate */
        RequestCreate: {
            /** Affectedarea */
            affectedArea?: string | null;
            /** Attachments */
            attachments?: components["schemas"]["RequestAttachmentCreate"][];
            /** Camera */
            camera?: string | null;
            /** Description */
            description: string;
            /**
             * Group
             * @enum {string}
             */
            group: "Desktop app or camera problem" | "Report problem" | "Other";
            /** Title */
            title: string;
        };
        /** RequestDetail */
        RequestDetail: {
            accountChange?: components["schemas"]["AccountChangeSummary"] | null;
            /** Affectedarea */
            affectedArea?: string | null;
            /** Attachments */
            attachments?: components["schemas"]["RequestAttachmentMetadata"][];
            /** Camera */
            camera?: string | null;
            /** Closedat */
            closedAt?: string | null;
            /** Code */
            code: string;
            /**
             * Createdat
             * Format: date-time
             */
            createdAt: string;
            /** Description */
            description: string;
            /** Enterpriseid */
            enterpriseId?: string | null;
            /** Enterprisename */
            enterpriseName?: string | null;
            /**
             * Group
             * @enum {string}
             */
            group: "Sign-in help" | "Desktop app or camera problem" | "Report problem" | "Account change" | "Other";
            /** Handledat */
            handledAt?: string | null;
            handledBy?: components["schemas"]["RequestHandler"] | null;
            /** Id */
            id: string;
            /** Messages */
            messages?: components["schemas"]["RequestMessageSummary"][];
            /** Requesteremail */
            requesterEmail?: string | null;
            /** Requestername */
            requesterName: string;
            /**
             * Seenbyit
             * @default false
             */
            seenByIt: boolean;
            /**
             * Status
             * @enum {string}
             */
            status: "In Progress" | "Resolved" | "Approved";
            /** Title */
            title: string;
            /**
             * Unread
             * @default false
             */
            unread: boolean;
            /**
             * Updated
             * @default false
             */
            updated: boolean;
            /**
             * Updatedat
             * Format: date-time
             */
            updatedAt: string;
        };
        /** RequestGroupUpdate */
        RequestGroupUpdate: {
            /**
             * Group
             * @enum {string}
             */
            group: "Sign-in help" | "Desktop app or camera problem" | "Report problem" | "Account change" | "Other";
        };
        /**
         * RequestHandler
         * @description The IT person handling a request.
         */
        RequestHandler: {
            /** Accountid */
            accountId: string;
            /** Name */
            name: string;
        };
        /** RequestMessageCreate */
        RequestMessageCreate: {
            /** Message */
            message: string;
        };
        /** RequestMessageSummary */
        RequestMessageSummary: {
            /** Authorid */
            authorId: string;
            /** Authorname */
            authorName: string;
            /** Authorrole */
            authorRole: string;
            /**
             * Createdat
             * Format: date-time
             */
            createdAt: string;
            /** Id */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "message" | "note" | "status";
            /** Message */
            message: string;
            /** Requestid */
            requestId: string;
        };
        /** RequestReadResponse */
        RequestReadResponse: {
            /** Readcount */
            readCount: number;
        };
        /** RequestReadUpdate */
        RequestReadUpdate: {
            /**
             * All
             * @default false
             */
            all: boolean;
            /** Requestids */
            requestIds?: string[];
        };
        /** RequestStatusUpdate */
        RequestStatusUpdate: {
            /**
             * Status
             * @enum {string}
             */
            status: "In Progress" | "Resolved" | "Approved";
        };
        /** RequestSummary */
        RequestSummary: {
            accountChange?: components["schemas"]["AccountChangeSummary"] | null;
            /** Affectedarea */
            affectedArea?: string | null;
            /** Attachments */
            attachments?: components["schemas"]["RequestAttachmentMetadata"][];
            /** Camera */
            camera?: string | null;
            /** Closedat */
            closedAt?: string | null;
            /** Code */
            code: string;
            /**
             * Createdat
             * Format: date-time
             */
            createdAt: string;
            /** Description */
            description: string;
            /** Enterpriseid */
            enterpriseId?: string | null;
            /** Enterprisename */
            enterpriseName?: string | null;
            /**
             * Group
             * @enum {string}
             */
            group: "Sign-in help" | "Desktop app or camera problem" | "Report problem" | "Account change" | "Other";
            /** Handledat */
            handledAt?: string | null;
            handledBy?: components["schemas"]["RequestHandler"] | null;
            /** Id */
            id: string;
            /** Requesteremail */
            requesterEmail?: string | null;
            /** Requestername */
            requesterName: string;
            /**
             * Seenbyit
             * @default false
             */
            seenByIt: boolean;
            /**
             * Status
             * @enum {string}
             */
            status: "In Progress" | "Resolved" | "Approved";
            /** Title */
            title: string;
            /**
             * Unread
             * @default false
             */
            unread: boolean;
            /**
             * Updated
             * @default false
             */
            updated: boolean;
            /**
             * Updatedat
             * Format: date-time
             */
            updatedAt: string;
        };
        /** RetentionCleanupCountsResponse */
        RetentionCleanupCountsResponse: {
            /** Activationtokens */
            activationTokens: number;
            /** Deletedrecords */
            deletedRecords: number;
            /** Emailchangerequests */
            emailChangeRequests: number;
            /** Emailoutboxrecords */
            emailOutboxRecords: number;
            /** Expiredemailchangerequests */
            expiredEmailChangeRequests: number;
            /** Passwordresetchallenges */
            passwordResetChallenges: number;
            /** Passwordresetratebuckets */
            passwordResetRateBuckets: number;
            /** Telemetrysnapshots */
            telemetrySnapshots: number;
        };
        /** RetentionStatusResponse */
        RetentionStatusResponse: {
            /** Batchsize */
            batchSize: number;
            /** Completedruns */
            completedRuns: number;
            /** Failedruns */
            failedRuns: number;
            /** Intervalseconds */
            intervalSeconds: number;
            /** Lastcompletedat */
            lastCompletedAt: string | null;
            lastCounts: components["schemas"]["RetentionCleanupCountsResponse"];
            /** Lastdurationseconds */
            lastDurationSeconds: number | null;
            /** Lasterror */
            lastError: string | null;
            /** Laststartedat */
            lastStartedAt: string | null;
            /** Running */
            running: boolean;
            /** Telemetrybatchsize */
            telemetryBatchSize: number;
            /** Telemetryretentiondays */
            telemetryRetentionDays: number;
            totalCounts: components["schemas"]["RetentionCleanupCountsResponse"];
            /** Workerready */
            workerReady: boolean;
        };
        /** SessionsSignedOutResponse */
        SessionsSignedOutResponse: {
            /** Signedout */
            signedOut: number;
        };
        /** StatusResponse */
        StatusResponse: {
            /** Status */
            status: string;
        };
        /** SupportRequest */
        SupportRequest: {
            /**
             * Email
             * Format: email
             */
            email: string;
            /** Message */
            message: string;
            /** Name */
            name: string;
        };
        /** SystemSettingsPayload */
        SystemSettingsPayload: {
            /** Updatedat */
            updatedAt?: string | null;
            /** Updatedby */
            updatedBy?: string | null;
            /** Values */
            values: {
                [key: string]: string | boolean | number;
            };
        };
        /** TelemetrySnapshotSummary */
        TelemetrySnapshotSummary: {
            /** Analyticsfps */
            analyticsFps?: number | null;
            /** Barangay */
            barangay?: string | null;
            /** Cameraid */
            cameraId?: string | null;
            /** Cameraname */
            cameraName?: string | null;
            /**
             * Capturedat
             * Format: date-time
             */
            capturedAt: string;
            /** Category */
            category?: string | null;
            /** Confirmeduniquecount */
            confirmedUniqueCount: number;
            /** Currentoccupancy */
            currentOccupancy: number | null;
            /** Degradeduniquecount */
            degradedUniqueCount: number;
            /** Enterpriseid */
            enterpriseId: string;
            /** Enterprisename */
            enterpriseName: string;
            /** Entries */
            entries: number | null;
            /** Error */
            error?: string | null;
            /** Exits */
            exits: number | null;
            /** Gatewaystatus */
            gatewayStatus: string;
            /** Id */
            id: string;
            monitoring?: components["schemas"]["DesktopCameraMonitoringSummary"];
            /** Peakoccupancy */
            peakOccupancy: number | null;
            /**
             * Receivedat
             * Format: date-time
             */
            receivedAt: string;
            /** Running */
            running: boolean;
            /** Status */
            status: string;
            /** Totalevents */
            totalEvents: number;
            /** Uniquecount */
            uniqueCount: number | null;
            /** Unsubmittedevents */
            unsubmittedEvents: number;
            /** Unsyncedevents */
            unsyncedEvents: number;
        };
        /**
         * TwoFactorChallengeResponse
         * @description The password was right and the account uses two-step verification: send a code next.
         */
        TwoFactorChallengeResponse: {
            /** Challengetoken */
            challengeToken: string;
            /** Expiresinseconds */
            expiresInSeconds: number;
            /**
             * Twofactorrequired
             * @default true
             * @constant
             */
            twoFactorRequired: true;
        };
        /** TwoFactorConfirmRequest */
        TwoFactorConfirmRequest: {
            /** Code */
            code: string;
        };
        /** TwoFactorConfirmResponse */
        TwoFactorConfirmResponse: {
            /** Recoverycodes */
            recoveryCodes: string[];
            user: components["schemas"]["AuthUser"];
        };
        /** TwoFactorDisableRequest */
        TwoFactorDisableRequest: {
            /** Currentpassword */
            currentPassword: string;
        };
        /** TwoFactorLoginRequest */
        TwoFactorLoginRequest: {
            /** Challengetoken */
            challengeToken: string;
            /** Code */
            code?: string | null;
            /** Recoverycode */
            recoveryCode?: string | null;
        };
        /** TwoFactorSetupResponse */
        TwoFactorSetupResponse: {
            /** Otpauthuri */
            otpauthUri: string;
            /** Secret */
            secret: string;
        };
        /** UserNotificationSummary */
        UserNotificationSummary: {
            /** Createdat */
            createdAt: string;
            /** Createdby */
            createdBy?: string | null;
            /** Id */
            id: string;
            /** Message */
            message: string;
            /** Readat */
            readAt?: string | null;
            /** Recipientaccountid */
            recipientAccountId: string;
            /** Recipiententerpriseid */
            recipientEnterpriseId?: string | null;
            /** Recipientrole */
            recipientRole: string;
            /**
             * Severity
             * @enum {string}
             */
            severity: "Info" | "Warning" | "Critical" | "Success";
            /** Sourceid */
            sourceId?: string | null;
            /** Sourcetype */
            sourceType?: string | null;
            /** Targetid */
            targetId?: string | null;
            /** Targetperiod */
            targetPeriod?: string | null;
            /** Title */
            title: string;
            /** Type */
            type: string;
        };
        /** ValidationError */
        ValidationError: {
            /** Context */
            ctx?: Record<string, never>;
            /** Input */
            input?: unknown;
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
        };
        /** VisitorInsightEnterprise */
        VisitorInsightEnterprise: {
            /**
             * Activitylevel
             * @enum {string}
             */
            activityLevel: "Usual" | "Busier Than Usual" | "No Recent Baseline";
            /** Barangay */
            barangay: string;
            /** Currentvisitors */
            currentVisitors: number;
            /** Differencepercent */
            differencePercent?: number | null;
            /** Enterpriseid */
            enterpriseId: string;
            /** Enterprisename */
            enterpriseName: string;
            /** Typicalvisitors */
            typicalVisitors?: number | null;
        };
        /** VisitorInsightPoint */
        VisitorInsightPoint: {
            /** Averagevisitors */
            averageVisitors: number | null;
            /** Estimateduniquecount */
            estimatedUniqueCount?: number | null;
            /** Label */
            label: string;
            /** Peakvisitors */
            peakVisitors: number | null;
            /**
             * Startat
             * Format: date-time
             */
            startAt: string;
        };
        /** VisitorInsightsSummary */
        VisitorInsightsSummary: {
            busiestEnterprise?: components["schemas"]["VisitorInsightEnterprise"] | null;
            /** Busiestperiodlabel */
            busiestPeriodLabel?: string | null;
            /** Comparisonmessage */
            comparisonMessage: string;
            /** Currentvisitors */
            currentVisitors: number | null;
            /** Differencepercent */
            differencePercent?: number | null;
            /**
             * End
             * @description Last day asked for, in Philippine time, when chosen by date.
             */
            end?: string | null;
            /** Lastupdatedat */
            lastUpdatedAt?: string | null;
            /**
             * Range
             * @description The preset range, or null when start and end chose the days.
             */
            range: ("today" | "7d" | "30d") | null;
            /** Scopeid */
            scopeId?: string | null;
            /** Scopename */
            scopeName: string;
            /**
             * Scopetype
             * @enum {string}
             */
            scopeType: "city" | "barangay" | "enterprise";
            /** Series */
            series?: components["schemas"]["VisitorInsightPoint"][];
            /**
             * Start
             * @description First day asked for, in Philippine time, when chosen by date.
             */
            start?: string | null;
            /** Typicalvisitors */
            typicalVisitors?: number | null;
            /** Unusuallybusy */
            unusuallyBusy?: components["schemas"]["VisitorInsightEnterprise"][];
        };
        /** VisitorRankingEnterprise */
        VisitorRankingEnterprise: {
            /** Barangay */
            barangay: string;
            /** Category */
            category: string;
            /** Enterpriseid */
            enterpriseId: string;
            /** Enterprisename */
            enterpriseName: string;
            /** Visitors */
            visitors: number;
        };
        /**
         * VisitorRankingSummary
         * @description Visitors per enterprise for a date range, for ranking enterprises, barangays or categories.
         */
        VisitorRankingSummary: {
            /**
             * Cameradays
             * @description Days counted from camera counts, today included.
             */
            cameraDays: number;
            /**
             * End
             * Format: date
             */
            end: string;
            /** Enterprises */
            enterprises: components["schemas"]["VisitorRankingEnterprise"][];
            /** Includestoday */
            includesToday: boolean;
            /**
             * Reportmonths
             * @description Whole past months, as YYYY-MM, counted from monthly reports.
             */
            reportMonths: string[];
            /**
             * Start
             * Format: date
             */
            start: string;
            /**
             * Uncovereddays
             * @description Days older than the camera history without a monthly report.
             */
            uncoveredDays: number;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    list_enterprise_accounts_accounts_enterprises_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"][];
                };
            };
        };
    };
    create_enterprise_account_accounts_enterprises_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EnterpriseAccountCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    search_enterprise_locations_accounts_enterprises_location_suggestions_get: {
        parameters: {
            query: {
                query: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EnterpriseLocationSuggestion"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_enterprise_account_accounts_enterprises__account_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EnterpriseAccountUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_enterprise_closures_accounts_enterprises__account_id__closures_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClosureSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    add_enterprise_closure_accounts_enterprises__account_id__closures_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClosureCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClosureSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_enterprise_closure_accounts_enterprises__account_id__closures__closure_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
                closure_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_enterprise_account_accounts_enterprises__account_or_enterprise_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_or_enterprise_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_enterprise_display_image_accounts_enterprises__account_or_enterprise_id__display_image_get: {
        parameters: {
            query?: {
                /** @description The displayImageVersion from the account summary. It gives each upload its own address so a cached older logo is never reused; the current logo is returned. */
                v?: string | null;
            };
            header?: never;
            path: {
                account_or_enterprise_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The enterprise's profile logo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/jpeg": unknown;
                    "image/png": unknown;
                    "image/webp": unknown;
                };
            };
            /** @description No such enterprise, or it has no logo. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_lgu_accounts_accounts_lgu_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"][];
                };
            };
        };
    };
    create_lgu_account_accounts_lgu_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LguAccountCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_lgu_account_accounts_lgu__account_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LguAccountUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    resend_activation_accounts__account_id__activation_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    resolve_verified_account_email_change_request_accounts__account_id__email_change_request_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountEmailChangeRequestResolution"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    send_account_password_reset_accounts__account_id__password_reset_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountPasswordResetSent"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_account_status_accounts__account_id__status_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                account_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountStatusUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_activity_logs_activity_logs_get: {
        parameters: {
            query?: {
                /** @description At most this many records, newest first (default and maximum 250). */
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActivityLogSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_cleanup_status_activity_logs_cleanup_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActivityLogCleanupStatus"];
                };
            };
        };
    };
    purge_expired_logs_activity_logs_purge_expired_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActivityLogPurgeResponse"];
                };
            };
        };
    };
    complete_activation_auth_account_activation_complete_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountActivationCompleteRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountActivationCompleteResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    validate_activation_link_auth_account_activation_validate_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountActivationValidateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountActivationValidateResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    change_password_auth_change_password_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PasswordChangeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    verify_email_change_link_auth_email_change_verify_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountEmailChangeVerifyRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountEmailChangeVerifyResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    forgot_password_request_auth_forgot_password_request_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ForgotPasswordRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ForgotPasswordRequestResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    forgot_password_reset_auth_forgot_password_reset_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ForgotPasswordResetRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatusResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    forgot_password_verify_auth_forgot_password_verify_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ForgotPasswordVerifyRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ForgotPasswordVerifyResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    login_auth_login_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResponse"] | components["schemas"]["TwoFactorChallengeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    login_two_factor_auth_login_two_factor_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TwoFactorLoginRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    logout_auth_logout_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: string;
                    };
                };
            };
        };
    };
    me_auth_me_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthUser"];
                };
            };
        };
    };
    get_preferences_auth_preferences_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountPreferences"];
                };
            };
        };
    };
    update_preferences_auth_preferences_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AccountPreferences"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountPreferences"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_profile_auth_profile_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProfileUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthUser"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_building_capacity_auth_profile_building_capacity_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BuildingCapacityUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthUser"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_business_email_change_status_auth_profile_business_email_change_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountEmailChangeStatusResponse"] | null;
                };
            };
        };
    };
    request_business_email_change_auth_profile_business_email_change_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BusinessEmailChangeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountChangeRequestResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    cancel_business_email_change_auth_profile_business_email_change_delete: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountChangeRequestResponse"];
                };
            };
        };
    };
    list_own_closures_auth_profile_closures_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClosureSummary"][];
                };
            };
        };
    };
    add_own_closure_auth_profile_closures_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClosureCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ClosureSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    remove_own_closure_auth_profile_closures__closure_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                closure_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    request_contact_number_change_auth_profile_contact_number_change_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactNumberChangeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountChangeRequestResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_profile_display_image_auth_profile_display_image_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProfileDisplayImageUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthUser"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    request_enterprise_name_change_auth_profile_enterprise_name_change_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EnterpriseNameChangeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccountChangeRequestResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_lead_admin_name_auth_profile_lead_admin_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LeadAdminNameUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthUser"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_own_opening_hours_auth_profile_opening_hours_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OpeningHours"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthUser"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    restore_session_auth_session_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResponse"];
                };
            };
        };
    };
    list_sessions_auth_sessions_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActiveSessionsResponse"];
                };
            };
        };
    };
    sign_out_other_sessions_auth_sessions_revoke_others_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionsSignedOutResponse"];
                };
            };
        };
    };
    sign_out_session_auth_sessions__session_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                session_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionsSignedOutResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    create_support_request_auth_support_request_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SupportRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatusResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_system_notice_auth_system_notice_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MaintenanceNoticePayload"];
                };
            };
        };
    };
    get_system_settings_auth_system_settings_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SystemSettingsPayload"];
                };
            };
        };
    };
    update_system_settings_auth_system_settings_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SystemSettingsPayload"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SystemSettingsPayload"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    confirm_setup_auth_two_factor_confirm_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TwoFactorConfirmRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TwoFactorConfirmResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    disable_auth_two_factor_disable_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TwoFactorDisableRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthUser"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    start_setup_auth_two_factor_setup_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TwoFactorSetupResponse"];
                };
            };
        };
    };
    health_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: string;
                    };
                };
            };
        };
    };
    health_health_head: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: string;
                    };
                };
            };
        };
    };
    list_email_deliveries_mail_deliveries_get: {
        parameters: {
            query?: {
                limit?: number;
                sinceDays?: number | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailDeliverySummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_email_delivery_mail_deliveries__delivery_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                delivery_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailDeliverySummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    retry_email_delivery_mail_deliveries__delivery_id__retry_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                delivery_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EmailDeliverySummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_retention_status_maintenance_retention_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RetentionStatusResponse"];
                };
            };
        };
    };
    run_retention_now_maintenance_retention_run_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RetentionStatusResponse"];
                };
            };
        };
    };
    list_alerts_operational_alerts_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationalAlertSummary"][];
                };
            };
        };
    };
    ask_question_operational_assistant_questions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssistantQuestion"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssistantReply"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_suggestions_operational_assistant_suggestions_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssistantSuggestions"];
                };
            };
        };
    };
    get_enterprise_desktop_backup_operational_desktop_backup_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DesktopBackup"] | null;
                };
            };
        };
    };
    save_enterprise_desktop_backup_operational_desktop_backup_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DesktopBackupUpload"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DesktopBackupSummary"];
                };
            };
            /** @description The upload was not based on the saved copy. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    report_connection_gap_operational_desktop_connection_gap_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DesktopConnectionGap"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    report_desktop_event_operational_desktop_events_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DesktopEvent"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_desktop_report_submissions_operational_desktop_report_submissions_get: {
        parameters: {
            query?: {
                /** @description Only this reporting period, for example October 2026. */
                period?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeReportSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    ingest_desktop_report_submission_operational_desktop_report_submissions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DesktopReportSubmissionIngest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeReportSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    ingest_desktop_telemetry_operational_desktop_telemetry_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DesktopTelemetryIngest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TelemetrySnapshotSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_enterprise_health_summaries_operational_enterprise_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EnterpriseHealthSummary"][];
                };
            };
        };
    };
    get_enterprise_health_summary_operational_enterprise_health__enterprise_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                enterprise_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EnterpriseHealthSummary"];
                };
            };
            /** @description No enterprise has this ID. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_enterprise_health_strip_operational_enterprise_health__enterprise_id__today_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                enterprise_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EnterpriseHealthToday"];
                };
            };
            /** @description No enterprise has this ID. */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_map_enterprises_operational_map_enterprises_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MapEnterpriseSummary"][];
                };
            };
        };
    };
    list_notifications_operational_notifications_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserNotificationSummary"][];
                };
            };
        };
    };
    create_enterprise_notification_operational_notifications_enterprise_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EnterpriseNotificationCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserNotificationSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_notification_read_status_operational_notifications__notification_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                notification_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NotificationReadUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserNotificationSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_report_enterprises_operational_reports_enterprises_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: unknown;
                    }[];
                };
            };
        };
    };
    list_final_report_submissions_operational_reports_final_get: {
        parameters: {
            query?: {
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinalReportSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    generate_final_report_operational_reports_final_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinalReportCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinalReportSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_final_report_workflow_status_operational_reports_final__report_id__status_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                report_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinalReportStatusUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinalReportSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_intake_report_submissions_operational_reports_intake_get: {
        parameters: {
            query?: {
                /** @description Only this reporting month, for example October 2026: every report sent for it. Without it, the newest reports of every month. */
                period?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeReportSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_intake_report_months_with_reports_operational_reports_intake_months_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeReportMonth"][];
                };
            };
        };
    };
    update_intake_report_status_operational_reports_intake__report_id__status_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                report_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReportStatusUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["IntakeReportSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_intake_report_verification_operational_reports_intake__report_id__verification_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                report_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportSubmissionVerification"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_request_summaries_operational_requests_get: {
        parameters: {
            query?: {
                /** @description Only this enterprise's requests: its enterprise ID or account id. */
                enterpriseId?: string | null;
                /** @description At most this many requests, newest first (default and maximum 200). */
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    send_request_operational_requests_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_requests_operational_requests_read_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestReadUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestReadResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_request_operational_requests__request_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_request_attachment_operational_requests__request_id__attachments__attachment_index__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
                attachment_index: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    move_request_operational_requests__request_id__group_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestGroupUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    reply_to_request_operational_requests__request_id__messages_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestMessageCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    add_note_for_it_operational_requests__request_id__notes_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestMessageCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    reopen_operational_requests__request_id__reopen_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    start_on_request_operational_requests__request_id__start_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    change_request_status_operational_requests__request_id__status_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestStatusUpdate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RequestDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_summary_operational_telemetry_summary_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationalSummary"];
                };
            };
        };
    };
    get_admin_visitor_insights_operational_visitor_insights_get: {
        parameters: {
            query?: {
                range?: "today" | "7d" | "30d";
                enterpriseId?: string | null;
                barangay?: string | null;
                /** @description First day, in Philippine time. Chooses the days instead of range. */
                start?: string | null;
                /** @description Last day, in Philippine time. Give it together with start. */
                end?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorInsightsSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_admin_visitor_ranking_operational_visitor_insights_ranking_get: {
        parameters: {
            query: {
                /** @description First day of the range, in Philippine time. */
                start: string;
                /** @description Last day of the range, in Philippine time. */
                end: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorRankingSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    email_readiness_ready_email_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    email_readiness_ready_email_head: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    maintenance_readiness_ready_maintenance_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    maintenance_readiness_ready_maintenance_head: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    realtime_readiness_ready_realtime_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
    realtime_readiness_ready_realtime_head: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                };
            };
        };
    };
}
