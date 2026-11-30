use std::path::Path;

fn main() {
    let out = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/lib/contracts.ts");
    if let Some(parent) = out.parent() {
        std::fs::create_dir_all(parent).expect("create src/lib directory");
    }
    let content = massdesk_core::contracts::typescript();
    std::fs::write(&out, content).expect("write src/lib/contracts.ts");
    println!("Generated {}", out.display());
}
