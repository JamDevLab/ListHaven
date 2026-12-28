-- For the regular clean-up. They hold only the rows it looks for: an index over all fields would grow the file and slow
-- down photo uploads.
CREATE INDEX fields_deleted ON fields (entity, hlc) WHERE field = 'deleted' AND value = 'true';
CREATE INDEX fields_photo ON fields (entity, scope_list_id) WHERE field = 'attrs.photo';
