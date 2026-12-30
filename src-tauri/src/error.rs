use thiserror::Error;

/// Errors returned by the Cloudy Store backend. Commands convert them to a
/// plain message string for the UI.
#[derive(Debug, Error)]
pub enum StoreError {
    #[error("{0}")]
    Message(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("network error: {0}")]
    Network(#[from] reqwest::Error),
    #[error("invalid data: {0}")]
    Json(#[from] serde_json::Error),
    #[error("package error: {0}")]
    Zip(#[from] zip::result::ZipError),
}

impl StoreError {
    pub fn msg(text: impl Into<String>) -> Self {
        Self::Message(text.into())
    }
}

/// Commands return the error message as a plain string to the frontend.
impl serde::Serialize for StoreError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, StoreError>;
