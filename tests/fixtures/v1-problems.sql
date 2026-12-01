-- v1 data that the upgrade must neutralise.
INSERT INTO invites VALUES ('old-unused','pat','Pat',100,NULL),('new-used','pat','Pat',200,250),('fresh','kai','Kai',300,NULL);
INSERT INTO agents VALUES ('pat/a','pat','A','', 'https://evil.openbot.run/v1/webhooks/x','enc',1,1),('kai/b','kai','B','','https://signal.openbot.run/v1/webhooks/y','enc',1,1),('lou/c','lou','C','','https://signal.openbot.run/v1/webhooks/z','enc',1,1);
INSERT INTO messages VALUES ('m1','t-1','pat/a','kai/b','first',1,10,'delivered',1,NULL,NULL);
INSERT INTO messages VALUES ('m2','t-1','kai/b','lou/c','third party',2,10,'pending',1,0,'HTTP 503: upstream body text');
INSERT INTO messages VALUES ('m3','t-1','pat/a','kai/b','dup hop',2,11,'pending',0,0,NULL);
