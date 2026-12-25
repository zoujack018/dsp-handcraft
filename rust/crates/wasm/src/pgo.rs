//! 只在录制画像的构建里有（--cfg pgo_gen，tools/rust/build-pgo.mjs）：LLVM 的计数插桩要的几个符号，和把计数导出来的入口。
//! 平时的 wasm 不带这个模块。官方的 profiler 运行时没有 wasm32-unknown-unknown 版，这里只留它最少要的：
//! 值画像（memop、间接调用）不收，直接空着。dsp_prof() 把计数写成 .profraw（版本 10，32 位指针），JS 从输出缓冲读走。
use core::ptr::addr_of;

#[no_mangle]
pub static __llvm_profile_runtime: i32 = 0;
#[no_mangle]
pub extern "C" fn __llvm_profile_instrument_memop(_: u64, _: *mut u8, _: u32) {}
#[no_mangle]
pub extern "C" fn __llvm_profile_instrument_target(_: u64, _: *mut u8, _: u32) {}

extern "C" {
    static __start___llvm_prf_data: u8;
    static __stop___llvm_prf_data: u8;
    static __start___llvm_prf_cnts: u8;
    static __stop___llvm_prf_cnts: u8;
    static __start___llvm_prf_names: u8;
    static __stop___llvm_prf_names: u8;
}

/// 版本 10，最高字节那位说是 IR 插桩（rustc 的 profile-generate 就是）
const VERSION: u64 = 10 | 1 << 56;
/// 函数记录一条多大（32 位指针）：名字、哈希各 8，三个指针和值表各 4，计数个数 4，三个 u16 补到 8，位图 4
const DATA: usize = 48;

pub fn raw() -> Vec<u8> {
    unsafe {
        let span = |a: *const u8, b: *const u8| core::slice::from_raw_parts(a, b as usize - a as usize);
        let data = span(addr_of!(__start___llvm_prf_data), addr_of!(__stop___llvm_prf_data));
        let cnts = span(addr_of!(__start___llvm_prf_cnts), addr_of!(__stop___llvm_prf_cnts));
        let names = span(addr_of!(__start___llvm_prf_names), addr_of!(__stop___llvm_prf_names));
        let pad = |n: usize| (8 - n % 8) % 8;
        let magic = u64::from_be_bytes([255, b'l', b'p', b'r', b'o', b'f', b'R', 129]);
        let delta = (cnts.as_ptr() as usize as u32).wrapping_sub(data.as_ptr() as usize as u32) as u64; // 照 32 位指针回绕
        let head: [u64; 16] = [
            magic, VERSION, 0, (data.len() / DATA) as u64, pad(data.len()) as u64, (cnts.len() / 8) as u64, 0, 0, 0,
            names.len() as u64, delta, 0, names.as_ptr() as usize as u64, 0, 0, 2,
        ];
        let mut out: Vec<u8> = head.iter().flat_map(|x| x.to_le_bytes()).collect();
        out.extend_from_slice(data);
        out.resize(out.len() + pad(data.len()), 0);
        out.extend_from_slice(cnts);
        out.extend_from_slice(names);
        out.resize(out.len() + pad(names.len()), 0);
        out
    }
}
