fn main() {
    // The app icon is built into the binary (and shown in the Dock in dev); rebuild
    // when it's regenerated, which Cargo wouldn't otherwise notice.
    println!("cargo:rerun-if-changed=icons");
    link_clang_runtime();
    tauri_build::build()
}

/// llama.cpp's Metal code uses `@available`, which calls `__isPlatformVersionAtLeast`
/// from clang's runtime. Rust doesn't link that runtime, so release builds for an
/// older macOS than the newest check fail to link without it.
fn link_clang_runtime() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("macos") {
        return;
    }
    let output = std::process::Command::new("clang")
        .arg("--print-resource-dir")
        .output()
        .expect("clang is needed to build the Mac app");
    let resource_dir = String::from_utf8(output.stdout).expect("clang printed a non-UTF-8 path");
    println!(
        "cargo:rustc-link-search=native={}/lib/darwin",
        resource_dir.trim()
    );
    println!("cargo:rustc-link-lib=static=clang_rt.osx");
}
