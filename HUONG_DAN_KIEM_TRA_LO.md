# Kiểm tra quản lý lô

Chạy `npm test`, `npm run build` và `npm run lint` trong thư mục dự án.
Kiểm thử tự động dùng dữ liệu giả và Sheet mô phỏng, không ghi vào Sheet thật.

## Checklist

1. Tạo lô và sửa tên thành `2024`. Kiểm tra bảng, form sửa và Excel đều giữ `2024`.
2. Nhập mã `00123`. Kiểm tra payload, ô B trên Sheet và ô Text trong Excel giữ đủ số 0.
3. Nhập `31122026`, chọn ngày bằng lịch và kiểm tra hai ô đồng bộ. Thử `32132026`, `29022025`, `29022024`, `0501` và `311226`. Ngày ngắn dùng năm hiện tại hoặc thế kỷ hiện tại.
4. Bấm lưu liên tiếp và thử cùng mã, tên, ngày khác chữ hoa hoặc khoảng trắng. Kiểm tra không tạo thêm dòng.
5. Sửa mã/tên của dòng đã tick. Kiểm tra ID và checkbox giữ nguyên sau tải lại. Rà soát nhóm trùng bằng mục mở rộng và đối chiếu từng ID trước khi sửa.
6. Chọn A–Z, Z–A và thứ tự mặc định. Kiểm tra tên chứa số như Lô 2 và Lô 10.
7. Ngắt mạng, lưu rồi tải lại. Bật mạng và thử lại. Kiểm tra trạng thái chờ/lỗi/đã đồng bộ và thứ tự thao tác.
8. Xuất Excel. Kiểm tra tên tệp có ngày, các cột riêng và định dạng Text cho mã/tên.

## Google Sheets

Giữ nguyên URL triển khai, Sheet ID, tên tab, cột A:G và giao thức phiên bản 2.
Mã Apps Script nằm tại `src/assets/googleAppsScript.txt`, với hai bản sao trong
`public/googleAppsScript_TwoTabs.js` và `server/scripts/googleAppsScript.js`.
Để áp dụng phần xử lý phía Sheet, cập nhật mã trong dự án Apps Script hiện có
và tạo phiên bản mới cho **deployment hiện có**. Triển khai website riêng không
tự cập nhật mã Apps Script.

Ô cũ đã bị Sheets đổi thành số/ngày có thể mất thông tin gốc. Ứng dụng hiển thị
giá trị đọc được và cảnh báo đối chiếu. Hãy sửa theo dữ liệu gốc đã xác nhận.
Không tự khôi phục số 0. Các dòng trùng lịch sử
được liệt kê để rà soát, không tự xóa hoặc gộp. ID giữ nguyên khi sửa tên.

Ngoại lệ theo yêu cầu sửa mã lô là chuỗi ngày cũ, chẳng hạn
`Fri Jan 01 0326 00:00:00 GMT+0706 (Indochina Time)`. Khi tải Sheet,
ứng dụng lấy năm từ hạn sử dụng của chính dòng và gửi cập nhật mã theo ID.
Ví dụ hạn `18/03/2029` cho mã `2029`. Chuỗi ngày dạng số chỉ được sửa
khi Sheet có cảnh báo ô ngày cũ. Dòng thiếu hạn hợp lệ hoặc trùng khóa được
giữ nguyên để đối chiếu. Tên thuốc và checkbox không thay đổi.

Trước khi cập nhật Apps Script trên Sheet thật, nên lưu bản sao Sheet. Nếu có
xung đột trùng lặp giữa hai thiết bị, hàng đợi giữ thay đổi trên máy và báo lỗi;
đối chiếu dữ liệu trước khi thử lại. Không xóa bộ nhớ trình duyệt khi còn hàng
đợi chưa đồng bộ.

## Xóa bản trùng

Mở mục rà soát, chọn **Giữ dòng này**, rồi bấm **Xóa bản trùng** trên dòng
khác. Chỉ xóa khi mã, tên, ngày và nhãn trùng nhau. Dấu kiểm được hợp nhất
vào dòng giữ lại. Apps Script lưu bản chụp dòng bị xóa trong Script Properties
với tiền tố `duplicate_archive_` trước khi xóa hàng. Nếu có dữ liệu ngoài
cột G hoặc không lưu được bản chụp, thao tác bị chặn.
Chức năng cần phiên bản Apps Script mới trên deployment hiện có.
