//! Deleting an account from inside the app: the server's account deletion functions
//! (supabase/migrations/…_account_deletion.sql), called from Rust because the webview
//! can't reach PostgREST directly. The page passes the Clerk session token it already
//! holds; the URL is fixed here, so the token only ever goes to Kineō's server.

use crate::sync::API_URL;
use std::time::Duration;
use tauri::State;

/// A server that takes the request but never answers counts as unreachable after this.
const TIMEOUT: Duration = Duration::from_secs(30);

/// The only functions the page may call through this.
const FUNCTIONS: [&str; 3] = [
    "request_account_deletion",
    "account_deletion_date",
    "cancel_account_deletion",
];

/// Errors the page turns into words (`@kineo/shared`'s account deletion messages):
/// `offline` when the server couldn't be reached, `status:<code>` when it refused,
/// `invalid` for anything else.
pub async fn call(
    client: &reqwest::Client,
    api_url: &str,
    token: &str,
    name: &str,
) -> Result<serde_json::Value, String> {
    if !FUNCTIONS.contains(&name) || token.is_empty() {
        return Err("invalid".to_string());
    }
    let response = client
        .post(format!("{api_url}/rpc/{name}"))
        .bearer_auth(token)
        .header("Content-Type", "application/json")
        .body("{}")
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(|_| "offline".to_string())?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("status:{}", status.as_u16()));
    }
    let body = response.bytes().await.map_err(|_| "offline".to_string())?;
    serde_json::from_slice(&body).map_err(|_| "invalid".to_string())
}

#[tauri::command]
pub async fn account_rpc(
    client: State<'_, reqwest::Client>,
    name: String,
    token: String,
) -> Result<serde_json::Value, String> {
    call(&client, API_URL, &token, &name).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{body_string, header, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    #[tokio::test]
    async fn posts_to_the_function_with_the_token() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/rest/v1/rpc/request_account_deletion"))
            .and(header("Authorization", "Bearer jwt"))
            .and(body_string("{}"))
            .respond_with(
                ResponseTemplate::new(200).set_body_string("\"2027-03-16T12:00:00+00:00\""),
            )
            .expect(1)
            .mount(&server)
            .await;
        let api = format!("{}/rest/v1", server.uri());
        let result = call(
            &reqwest::Client::new(),
            &api,
            "jwt",
            "request_account_deletion",
        )
        .await;
        assert_eq!(result, Ok(serde_json::json!("2027-03-16T12:00:00+00:00")));
    }

    #[tokio::test]
    async fn passes_null_through() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/rest/v1/rpc/account_deletion_date"))
            .respond_with(ResponseTemplate::new(200).set_body_string("null"))
            .mount(&server)
            .await;
        let api = format!("{}/rest/v1", server.uri());
        let result = call(
            &reqwest::Client::new(),
            &api,
            "jwt",
            "account_deletion_date",
        )
        .await;
        assert_eq!(result, Ok(serde_json::Value::Null));
    }

    #[tokio::test]
    async fn reports_a_refusal_by_status() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(401))
            .mount(&server)
            .await;
        let api = format!("{}/rest/v1", server.uri());
        let result = call(
            &reqwest::Client::new(),
            &api,
            "jwt",
            "cancel_account_deletion",
        )
        .await;
        assert_eq!(result, Err("status:401".to_string()));
    }

    #[tokio::test]
    async fn refuses_other_functions_and_empty_tokens_without_a_request() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(200))
            .expect(0)
            .mount(&server)
            .await;
        let api = format!("{}/rest/v1", server.uri());
        let client = reqwest::Client::new();
        assert_eq!(
            call(&client, &api, "jwt", "purge_account").await,
            Err("invalid".to_string())
        );
        assert_eq!(
            call(&client, &api, "", "account_deletion_date").await,
            Err("invalid".to_string())
        );
    }

    #[tokio::test]
    async fn says_offline_when_nothing_answers() {
        let result = call(
            &reqwest::Client::new(),
            "http://127.0.0.1:9/rest/v1",
            "jwt",
            "account_deletion_date",
        )
        .await;
        assert_eq!(result, Err("offline".to_string()));
    }
}
