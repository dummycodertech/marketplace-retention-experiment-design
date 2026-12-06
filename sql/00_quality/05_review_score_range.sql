-- Quality Check 05: review_score values in 1..5
SELECT
    'review_score_in_1_to_5' AS check_name,
    CASE WHEN COUNT(*) FILTER (WHERE review_score NOT IN (1, 2, 3, 4, 5) OR review_score IS NULL) = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    COUNT(*) FILTER (WHERE review_score NOT IN (1, 2, 3, 4, 5) OR review_score IS NULL)::BIGINT AS violation_count,
    COUNT(*)::BIGINT AS total_checked,
    'Checks all raw_order_reviews rows have integer review_score between 1 and 5' AS notes
FROM raw_order_reviews;
