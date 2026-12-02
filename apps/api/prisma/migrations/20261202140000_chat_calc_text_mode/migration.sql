-- «Расчёт» as a plain message with buttons when Telegram refuses widgets.
ALTER TABLE chat_calcs ADD COLUMN IF NOT EXISTS text_mode BOOLEAN NOT NULL DEFAULT false;
