CREATE INDEX "addresses_province_idx" ON "customer_addresses" USING btree ("province_id");--> statement-breakpoint
CREATE INDEX "addresses_district_idx" ON "customer_addresses" USING btree ("district_id");--> statement-breakpoint
CREATE INDEX "exchange_rates_created_by_idx" ON "exchange_rates" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "order_items_variant_idx" ON "order_items" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "order_items_product_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "status_history_changed_by_idx" ON "order_status_history" USING btree ("changed_by");--> statement-breakpoint
CREATE INDEX "orders_shipping_province_idx" ON "orders" USING btree ("shipping_province_id");--> statement-breakpoint
CREATE INDEX "receipts_reviewed_by_idx" ON "payment_receipts" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX "images_variant_idx" ON "product_images" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "product_relations_related_idx" ON "product_relations" USING btree ("related_product_id");--> statement-breakpoint
CREATE INDEX "provinces_zone_idx" ON "provinces" USING btree ("shipping_zone_id");--> statement-breakpoint
CREATE INDEX "settings_updated_by_idx" ON "settings" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "batches_created_by_idx" ON "stock_batches" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "movements_batch_idx" ON "stock_movements" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "movements_created_by_idx" ON "stock_movements" USING btree ("created_by");