use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum CredentialKind {
    FrpsToken,
    FrpcAdmin,
}

impl CredentialKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::FrpsToken => "frps-token",
            Self::FrpcAdmin => "frpc-admin",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "frps-token" => Some(Self::FrpsToken),
            "frpc-admin" => Some(Self::FrpcAdmin),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum CredentialProvider {
    MacosKeychain,
    WindowsCredential,
    EncryptedFallback,
    Memory,
}

impl CredentialProvider {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::MacosKeychain => "macos-keychain",
            Self::WindowsCredential => "windows-credential",
            Self::EncryptedFallback => "encrypted-fallback",
            Self::Memory => "memory",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "macos-keychain" => Some(Self::MacosKeychain),
            "windows-credential" => Some(Self::WindowsCredential),
            "encrypted-fallback" => Some(Self::EncryptedFallback),
            "memory" => Some(Self::Memory),
            _ => None,
        }
    }

    pub fn platform_default() -> Self {
        #[cfg(target_os = "macos")]
        {
            Self::MacosKeychain
        }
        #[cfg(target_os = "windows")]
        {
            Self::WindowsCredential
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            Self::EncryptedFallback
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialReference {
    pub id: String,
    pub kind: CredentialKind,
    pub provider: CredentialProvider,
    pub provider_key: String,
    pub created_at: String,
    pub updated_at: String,
}
