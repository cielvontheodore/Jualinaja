use rusb::{Context, Device, Direction, TransferType, UsbContext};
use serde::Serialize;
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UsbPrinterInfo {
    vendor_id: u16,
    product_id: u16,
    product_name: Option<String>,
    serial_number: Option<String>,
    manufacturer: Option<String>,
}

fn is_printer_device(device: &Device<Context>) -> bool {
    if let Ok(descriptor) = device.device_descriptor() {
        if descriptor.class_code() == 7 {
            return true;
        }
    }
    if let Ok(config) = device.active_config_descriptor() {
        for interface in config.interfaces() {
            for setting in interface.descriptors() {
                if setting.class_code() == 7 {
                    return true;
                }
            }
        }
    }
    false
}

fn device_strings(device: &Device<Context>) -> (Option<String>, Option<String>, Option<String>) {
    let Ok(descriptor) = device.device_descriptor() else {
        return (None, None, None);
    };
    let Ok(handle) = device.open() else {
        return (None, None, None);
    };
    (
        handle.read_product_string_ascii(&descriptor).ok(),
        handle.read_serial_number_string_ascii(&descriptor).ok(),
        handle.read_manufacturer_string_ascii(&descriptor).ok(),
    )
}

#[tauri::command]
fn list_usb_printers() -> Result<Vec<UsbPrinterInfo>, String> {
    let context = Context::new().map_err(|error| format!("Gagal membuka USB: {error}"))?;
    let devices = context
        .devices()
        .map_err(|error| format!("Gagal membaca daftar USB: {error}"))?;

    let mut printers = Vec::new();
    for device in devices.iter() {
        if !is_printer_device(&device) {
            continue;
        }
        let Ok(descriptor) = device.device_descriptor() else {
            continue;
        };
        let (product_name, serial_number, manufacturer) = device_strings(&device);
        printers.push(UsbPrinterInfo {
            vendor_id: descriptor.vendor_id(),
            product_id: descriptor.product_id(),
            product_name,
            serial_number,
            manufacturer,
        });
    }

    Ok(printers)
}

fn write_usb(
    vendor_id: u16,
    product_id: u16,
    serial_number: Option<String>,
    data: &[u8],
) -> Result<(), String> {
    let context = Context::new().map_err(|error| format!("Gagal membuka USB: {error}"))?;
    let devices = context
        .devices()
        .map_err(|error| format!("Gagal membaca daftar USB: {error}"))?;

    let mut selected = None;
    for device in devices.iter() {
        let Ok(descriptor) = device.device_descriptor() else {
            continue;
        };
        if descriptor.vendor_id() != vendor_id || descriptor.product_id() != product_id {
            continue;
        }
        if let Some(expected) = serial_number.as_deref() {
            let serial = device
                .open()
                .ok()
                .and_then(|handle| handle.read_serial_number_string_ascii(&descriptor).ok());
            if serial.as_deref() != Some(expected) {
                continue;
            }
        }
        selected = Some(device);
        break;
    }

    let Some(device) = selected else {
        return Err(
            "Printer USB tidak ditemukan. Pastikan kabel terpasang dan izin USB tersedia.".into(),
        );
    };

    let config = device
        .active_config_descriptor()
        .map_err(|error| format!("Gagal membaca konfigurasi USB: {error}"))?;

    let mut target = None;
    'interfaces: for interface in config.interfaces() {
        for setting in interface.descriptors() {
            for endpoint in setting.endpoint_descriptors() {
                if endpoint.direction() == Direction::Out
                    && endpoint.transfer_type() == TransferType::Bulk
                {
                    target = Some((interface.number(), endpoint.address()));
                    break 'interfaces;
                }
            }
        }
    }

    let Some((interface_number, endpoint_address)) = target else {
        return Err("Printer USB tidak punya endpoint bulk OUT.".into());
    };

    let handle = device
        .open()
        .map_err(|error| format!("Gagal membuka printer USB: {error}"))?;
    handle.set_auto_detach_kernel_driver(true).ok();
    handle
        .claim_interface(interface_number)
        .map_err(|error| format!("Gagal mengambil alih printer USB: {error}"))?;

    let written = handle
        .write_bulk(endpoint_address, data, Duration::from_secs(10))
        .map_err(|error| format!("Gagal mengirim data ke printer USB: {error}"))?;

    handle.release_interface(interface_number).ok();

    if written != data.len() {
        return Err(format!(
            "Hanya {written} dari {} byte yang terkirim ke printer.",
            data.len()
        ));
    }

    Ok(())
}

#[tauri::command]
async fn print_usb(
    vendor_id: u16,
    product_id: u16,
    serial_number: Option<String>,
    data: Vec<u8>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        write_usb(vendor_id, product_id, serial_number, &data)
    })
    .await
    .map_err(|error| format!("Tugas cetak USB gagal: {error}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            print_tcp,
            list_usb_printers,
            print_usb
        ])
        .run(tauri::generate_context!())
        .expect("error while running Jualinaja");
}
