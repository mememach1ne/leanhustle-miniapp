-- Shop items in carts kept a www.poizon.com link that opens the home page.
UPDATE cart_items
SET dewu_link = replace(dewu_link, 'https://www.poizon.com/product/detail?spuId=', 'https://fast.dewu.com/page/productDetail?spuId=')
WHERE dewu_link LIKE 'https://www.poizon.com/product/detail?spuId=%';
