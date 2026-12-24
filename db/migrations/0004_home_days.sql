-- 홈 첫 화면을 하루에 몇 번 열고 몇 번 써 봤는지. 횟수만 있고 손님 정보는 없다.
CREATE TABLE IF NOT EXISTS home_days (day TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, what));
