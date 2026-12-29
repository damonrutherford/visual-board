-- Deletes every account and board. Take a backup first.
drop table preferences, board_documents, boards, "rateLimit", "verification", "account", "session", "user";
