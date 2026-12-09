use std::io::Write;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

/// Kirim byte ESC/POS mentah ke printer thermal jaringan (port 9100 umumnya).
#[tauri::command]
fn print_tcp(host: String, port: u16, data: Vec<u8>) -> Result<(), String> {
    let addresses = (host.as_str(), port)
        .to_socket_addrs()
        .map_err(|error| format!("Alamat printer tidak valid: {error}"))?;

    let mut last_error = String::from("Alamat printer tidak ditemukan");
    for address in addresses {
        match TcpStream::connect_timeout(&address, Duration::from_secs(5)) {
            Ok(mut stream) => {
                stream.set_write_timeout(Some(Duration::from_secs(10))).ok();
                stream
                    .write_all(&data)
                    .map_err(|error| format!("Gagal mengirim data ke printer: {error}"))?;
                stream
                    .flush()
                    .map_err(|error| format!("Gagal mengirim data ke printer: {error}"))?;
                return Ok(());
            }
            Err(error) => last_error = error.to_string(),
        }
    }

    Err(format!("Tidak bisa terhubung ke printer: {last_error}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![print_tcp])
        .run(tauri::generate_context!())
        .expect("error while running Jualinaja");
}
