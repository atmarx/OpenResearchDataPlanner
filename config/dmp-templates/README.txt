DMP templates: the Data Management Plan text for each service, one Markdown
(Handlebars) file per service and tier, keyed by path: hpc-storage/high.md is
"hpc-storage/high", which a mapping's dmp_template names.

The base ships none: they describe your services.  Put yours in your layer
(layers/<your-school>/dmp-templates/); layers/northwinds/dmp-templates/ is a
worked example.  A layer's file of the same path replaces the base's.
Reference: docs/ADMIN-GUIDE/CUSTOMIZE.md
