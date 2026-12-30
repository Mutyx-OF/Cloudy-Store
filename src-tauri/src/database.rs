use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::Result;

/// One row of the local installed-app database. The database is the source of
/// truth for what is installed; the catalogue only describes what is available.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledApp {
    pub id: String,
    pub name: String,
    pub version: String,
    pub install_path: String,
    pub launch_exe: String,
    pub uninstaller: Option<String>,
    pub uninstall_args: Option<Vec<String>>,
    pub package_type: String,
    pub package_url: String,
    pub sha256: String,
    pub installed_at: String,
    pub updated_at: String,
}

pub fn open(path: &Path) -> Result<Connection> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS installed_apps (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            version TEXT NOT NULL,
            install_path TEXT NOT NULL,
            launch_exe TEXT NOT NULL,
            uninstaller TEXT,
            uninstall_args TEXT,
            package_type TEXT NOT NULL,
            package_url TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            installed_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
         );",
    )?;
    Ok(conn)
}

fn row_to_app(row: &rusqlite::Row<'_>) -> rusqlite::Result<InstalledApp> {
    let uninstall_args: Option<String> = row.get(6)?;
    Ok(InstalledApp {
        id: row.get(0)?,
        name: row.get(1)?,
        version: row.get(2)?,
        install_path: row.get(3)?,
        launch_exe: row.get(4)?,
        uninstaller: row.get(5)?,
        uninstall_args: uninstall_args.and_then(|t| serde_json::from_str(&t).ok()),
        package_type: row.get(7)?,
        package_url: row.get(8)?,
        sha256: row.get(9)?,
        installed_at: row.get(10)?,
        updated_at: row.get(11)?,
    })
}

pub fn list(conn: &Connection) -> Result<Vec<InstalledApp>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, version, install_path, launch_exe, uninstaller, uninstall_args,
                package_type, package_url, sha256, installed_at, updated_at
         FROM installed_apps ORDER BY name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], row_to_app)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn get(conn: &Connection, id: &str) -> Result<Option<InstalledApp>> {
    let app = conn
        .query_row(
            "SELECT id, name, version, install_path, launch_exe, uninstaller, uninstall_args,
                    package_type, package_url, sha256, installed_at, updated_at
             FROM installed_apps WHERE id = ?1",
            params![id],
            row_to_app,
        )
        .optional()?;
    Ok(app)
}

pub fn upsert(conn: &Connection, app: &InstalledApp) -> Result<()> {
    conn.execute(
        "INSERT INTO installed_apps (id, name, version, install_path, launch_exe, uninstaller,
                uninstall_args, package_type, package_url, sha256, installed_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            version = excluded.version,
            install_path = excluded.install_path,
            launch_exe = excluded.launch_exe,
            uninstaller = excluded.uninstaller,
            uninstall_args = excluded.uninstall_args,
            package_type = excluded.package_type,
            package_url = excluded.package_url,
            sha256 = excluded.sha256,
            updated_at = excluded.updated_at",
        params![
            app.id,
            app.name,
            app.version,
            app.install_path,
            app.launch_exe,
            app.uninstaller,
            app.uninstall_args.as_ref().map(|v| serde_json::to_string(v).unwrap_or_default()),
            app.package_type,
            app.package_url,
            app.sha256,
            app.installed_at,
            app.updated_at,
        ],
    )?;
    Ok(())
}

pub fn remove(conn: &Connection, id: &str) -> Result<()> {
    conn.execute("DELETE FROM installed_apps WHERE id = ?1", params![id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> InstalledApp {
        InstalledApp {
            id: "cloudy-elo".into(),
            name: "ELO Ghost".into(),
            version: "1.0.0".into(),
            install_path: "C:/Users/Test/Programs/Cloudy/cloudy-elo".into(),
            launch_exe: "elo.exe".into(),
            uninstaller: None,
            uninstall_args: None,
            package_type: "zip".into(),
            package_url: "https://example.com/elo.zip".into(),
            sha256: "a".repeat(64),
            installed_at: "2026-01-01T00:00:00Z".into(),
            updated_at: "2026-01-01T00:00:00Z".into(),
        }
    }

    #[test]
    fn stores_and_updates_rows() {
        let dir = std::env::temp_dir().join(format!("cloudy-store-db-test-{}", uuid::Uuid::new_v4()));
        let conn = open(&dir.join("store.db")).unwrap();
        let mut app = sample();
        upsert(&conn, &app).unwrap();
        assert_eq!(list(&conn).unwrap().len(), 1);

        app.version = "1.1.0".into();
        app.updated_at = "2026-02-01T00:00:00Z".into();
        upsert(&conn, &app).unwrap();
        let stored = get(&conn, "cloudy-elo").unwrap().unwrap();
        assert_eq!(stored.version, "1.1.0");
        assert_eq!(stored.installed_at, "2026-01-01T00:00:00Z");

        remove(&conn, "cloudy-elo").unwrap();
        assert!(list(&conn).unwrap().is_empty());
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
