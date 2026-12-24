//! 첫 편 페이지의 판단: 값(offer), 페이지 채우기(page), 접수(order). 화면과 저장은 밖에서 한다.
pub mod lines;
pub mod offer;
pub mod order;
pub mod page;

/// 바깥(워커)이 글을 써 넣을 자리를 빌려준다.
#[unsafe(no_mangle)]
pub extern "C" fn room(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()).cast()
}
/// 물음을 받아 답을 돌려준다. 답의 자리와 길이를 한 수에 담는다. 물음 자리는 여기서 거둔다.
///
/// # Safety
/// `ptr`과 `len`은 `room`이 준 그대로여야 하고, 한 번만 쓴다.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ask(ptr: *mut u8, len: usize) -> u64 {
    // SAFETY: 위 약속대로 room이 준 자리다.
    let input = unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) };
    let out = order::handle(&serde_json::from_slice(&input).unwrap_or_default()).to_string().into_bytes().into_boxed_slice();
    let size = out.len();
    ((Box::into_raw(out).cast::<u8>() as u64) << 32) | size as u64
}
/// 다 읽은 답의 자리를 돌려받는다.
///
/// # Safety
/// `ask`가 준 자리와 길이 그대로여야 하고, 한 번만 부른다.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn done(ptr: *mut u8, len: usize) {
    // SAFETY: 위 약속대로 ask가 준 자리다.
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
}
