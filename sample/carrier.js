(function(root){root.EXAMPLES=root.EXAMPLES || {};root.EXAMPLES["carrier"]={
  "last_node_id": 18,
  "last_link_id": 31,
  "nodes": [
    {
      "id": 1,
      "type": "factory/basic",
      "pos": [
        -519,
        252
      ],
      "size": [
        230,
        110
      ],
      "inputs": [],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [
            6
          ],
          "__lastSet": null,
          "__animToken": null,
          "portId": "out-1",
          "channel": "entity",
          "flowManaged": true
        }
      ],
      "title": "Source",
      "properties": {
        "basicNodeVersion": 3,
        "role": "source",
        "flow": {
          "version": 2,
          "nodes": [],
          "links": [],
          "counters": {}
        },
        "initialContents": [],
        "flipIO": false,
        "source": {
          "entries": [
            {
              "typeId": "type-a",
              "count": 1,
              "children": []
            },
            {
              "typeId": "type-b",
              "count": 1,
              "children": []
            }
          ],
          "intervalSec": 0,
          "repeat": true
        }
      }
    },
    {
      "id": 6,
      "type": "factory/basic",
      "pos": [
        -237,
        246
      ],
      "size": [
        230,
        110
      ],
      "order": 4,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": 6,
          "portId": "in-1",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [
            20
          ],
          "slot_index": 0,
          "__lastSet": null,
          "__animToken": null,
          "portId": "out-1",
          "channel": "entity"
        }
      ],
      "title": "Equipment",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-1"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-1"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1056,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 5
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                196
              ],
              "flipIO": true
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                796,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 1,
            "outPort": 1,
            "process": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [],
        "flipIO": false
      }
    },
    {
      "id": 13,
      "type": "factory/basic",
      "pos": [
        273,
        254
      ],
      "size": [
        230,
        110
      ],
      "order": 12,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": null,
          "portId": "in-1",
          "channel": "entity"
        },
        {
          "name": "inPort2",
          "type": "entity",
          "link": 15,
          "portId": "in-2",
          "channel": "entity"
        },
        {
          "name": "inPort3",
          "type": "entity",
          "link": 19,
          "portId": "in-3",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [],
          "portId": "out-1",
          "channel": "entity"
        },
        {
          "name": "outPort2",
          "type": "entity",
          "links": [
            16
          ],
          "slot_index": 1,
          "portId": "out-2",
          "channel": "entity"
        },
        {
          "name": "outPort3",
          "type": "entity",
          "links": [
            18
          ],
          "slot_index": 2,
          "portId": "out-3",
          "channel": "entity"
        }
      ],
      "title": "Transport Route",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-2"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "inPort2",
              "kind": "inPort",
              "config": {
                "portId": "in-3"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                176
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-2"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1576,
                16
              ]
            },
            {
              "id": "outPort2",
              "kind": "outPort",
              "config": {
                "portId": "out-3"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1576,
                176
              ]
            },
            {
              "id": "entityRouter1",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 1
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 0.3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                356
              ],
              "flipIO": true
            },
            {
              "id": "entityRouter2",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "type-carrier-1"
                },
                {
                  "id": "outPort2",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                1316,
                176
              ]
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                1056,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort1"
            },
            {
              "from": "inPort2",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort2"
            },
            {
              "from": "entityRouter1",
              "output": "outPort1",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "entityRouter2",
              "input": "inPort1"
            },
            {
              "from": "entityRouter2",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "entityRouter2",
              "output": "outPort2",
              "to": "outPort2",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 2,
            "outPort": 2,
            "entityRouter": 2,
            "process": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [],
        "flipIO": false,
        "initialFlowNodeId": "entityRouter1"
      }
    },
    {
      "id": 10,
      "type": "factory/basic",
      "pos": [
        11,
        248
      ],
      "size": [
        230,
        110
      ],
      "order": 10,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": null,
          "portId": "in-1",
          "channel": "entity"
        },
        {
          "name": "inPort2",
          "type": "entity",
          "link": 17,
          "portId": "in-2",
          "channel": "entity"
        },
        {
          "name": "inPort3",
          "type": "entity",
          "link": 20,
          "portId": "in-3",
          "channel": "entity"
        },
        {
          "name": "inPort4",
          "type": "entity",
          "link": null,
          "portId": "in-4",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [],
          "portId": "out-1",
          "channel": "entity"
        },
        {
          "name": "outPort2",
          "type": "entity",
          "links": [
            15
          ],
          "slot_index": 1,
          "portId": "out-2",
          "channel": "entity"
        },
        {
          "name": "outPort3",
          "type": "entity",
          "links": [],
          "portId": "out-3",
          "channel": "entity"
        },
        {
          "name": "outPort4",
          "type": "entity",
          "links": [
            19
          ],
          "slot_index": 3,
          "portId": "out-4",
          "channel": "entity"
        }
      ],
      "title": "Transport Route",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-2"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "inPort2",
              "kind": "inPort",
              "config": {
                "portId": "in-3"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                176
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-2"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1576,
                16
              ]
            },
            {
              "id": "outPort2",
              "kind": "outPort",
              "config": {
                "portId": "out-4"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1576,
                176
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 1
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "palletizing1",
              "kind": "Palletizing",
              "config": {},
              "inputs": [
                {
                  "id": "parentInPort"
                },
                {
                  "id": "childInPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 0.3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                666,
                356
              ],
              "flipIO": true
            },
            {
              "id": "entityRouter1",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "type-carrier-1"
                },
                {
                  "id": "outPort2",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                1316,
                176
              ]
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                1056,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "palletizing1",
              "input": "parentInPort"
            },
            {
              "from": "inPort2",
              "output": "outPort",
              "to": "palletizing1",
              "input": "childInPort"
            },
            {
              "from": "palletizing1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "entityRouter1",
              "input": "inPort1"
            },
            {
              "from": "entityRouter1",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "entityRouter1",
              "output": "outPort2",
              "to": "outPort2",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 2,
            "outPort": 2,
            "process": 1,
            "palletizing": 1,
            "recovery": 1,
            "entityRouter": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [
          {
            "typeId": "type-carrier-1",
            "quantity": 1,
            "load": "empty",
            "children": []
          }
        ],
        "flipIO": false,
        "initialFlowNodeId": "inPort1"
      }
    },
    {
      "id": 3,
      "type": "factory/basic",
      "pos": [
        1283,
        264
      ],
      "size": [
        230,
        110
      ],
      "order": 7,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": 14,
          "portId": "in-1",
          "channel": "entity",
          "flowManaged": true,
          "entityRole": "item"
        }
      ],
      "outputs": [],
      "title": "Sink",
      "properties": {
        "basicNodeVersion": 3,
        "role": "sink",
        "flow": {
          "version": 2,
          "nodes": [],
          "links": [],
          "counters": {}
        },
        "initialContents": [],
        "flipIO": false
      }
    },
    {
      "id": 2,
      "type": "factory/basic",
      "pos": [
        527.46142578125,
        241.84616088867188
      ],
      "size": [
        230,
        110
      ],
      "order": 6,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": null,
          "portId": "in-1",
          "channel": "entity"
        },
        {
          "name": "inPort2",
          "type": "entity",
          "link": 16,
          "portId": "in-2",
          "channel": "entity"
        },
        {
          "name": "inPort3",
          "type": "entity",
          "link": null,
          "portId": "in-3",
          "channel": "entity"
        },
        {
          "name": "inPort4",
          "type": "entity",
          "link": 18,
          "portId": "in-4",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [
            27
          ],
          "portId": "out-1",
          "channel": "entity"
        },
        {
          "name": "outPort2",
          "type": "entity",
          "links": [
            11
          ],
          "slot_index": 1,
          "portId": "out-2",
          "channel": "entity"
        },
        {
          "name": "outPort3",
          "type": "entity",
          "links": [
            28
          ],
          "slot_index": 2,
          "portId": "out-3",
          "channel": "entity"
        },
        {
          "name": "outPort4",
          "type": "entity",
          "links": [
            26
          ],
          "slot_index": 3,
          "portId": "out-4",
          "channel": "entity"
        }
      ],
      "title": "Route R1",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-2"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "inPort2",
              "kind": "inPort",
              "config": {
                "portId": "in-4"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                176
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-1"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1836,
                16
              ]
            },
            {
              "id": "outPort2",
              "kind": "outPort",
              "config": {
                "portId": "out-2"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1836,
                176
              ]
            },
            {
              "id": "outPort3",
              "kind": "outPort",
              "config": {
                "portId": "out-3"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1836,
                336
              ]
            },
            {
              "id": "outPort4",
              "kind": "outPort",
              "config": {
                "portId": "out-4"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1836,
                496
              ]
            },
            {
              "id": "entityRouter1",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 1
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                16
              ]
            },
            {
              "id": "dePalletizing1",
              "kind": "DePalletizing",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "parentOutPort"
                },
                {
                  "id": "childOutPort"
                }
              ],
              "pos": [
                1056,
                16
              ]
            },
            {
              "id": "entityRouter2",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                1316,
                16
              ]
            },
            {
              "id": "entityRouter3",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "type-a"
                },
                {
                  "id": "outPort2",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                1576,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 0.3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                926,
                676
              ],
              "flipIO": true
            },
            {
              "id": "entityRouter4",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "type-carrier-1"
                },
                {
                  "id": "outPort2",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                1576,
                336
              ]
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                1316,
                176
              ]
            }
          ],
          "links": [
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort1"
            },
            {
              "from": "inPort2",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort2"
            },
            {
              "from": "entityRouter1",
              "output": "outPort1",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "dePalletizing1",
              "input": "inPort"
            },
            {
              "from": "dePalletizing1",
              "output": "childOutPort",
              "to": "entityRouter2",
              "input": "inPort1"
            },
            {
              "from": "entityRouter2",
              "output": "outPort1",
              "to": "entityRouter3",
              "input": "inPort1"
            },
            {
              "from": "entityRouter3",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "entityRouter3",
              "output": "outPort2",
              "to": "outPort3",
              "input": "inPort"
            },
            {
              "from": "dePalletizing1",
              "output": "parentOutPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "entityRouter4",
              "input": "inPort1"
            },
            {
              "from": "entityRouter4",
              "output": "outPort1",
              "to": "outPort2",
              "input": "inPort"
            },
            {
              "from": "entityRouter4",
              "output": "outPort2",
              "to": "outPort4",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 2,
            "outPort": 4,
            "entityRouter": 4,
            "process": 1,
            "dePalletizing": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [],
        "flipIO": false,
        "initialFlowNodeId": "entityRouter1"
      }
    },
    {
      "id": 17,
      "type": "factory/basic",
      "pos": [
        877,
        260.8999938964844
      ],
      "size": [
        230,
        110
      ],
      "order": 14,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": 27,
          "portId": "in-1",
          "channel": "entity"
        },
        {
          "name": "inPort2",
          "type": "entity",
          "link": 28,
          "portId": "in-2",
          "channel": "entity"
        },
        {
          "name": "parentInPort",
          "portId": "parent-in",
          "type": "entity",
          "channel": "entity",
          "link": 31
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [
            29
          ],
          "slot_index": 0,
          "portId": "out-1",
          "channel": "entity"
        }
      ],
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-1"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "inPort2",
              "kind": "inPort",
              "config": {
                "portId": "in-2"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                176
              ]
            },
            {
              "id": "inPort3",
              "kind": "inPort",
              "config": {
                "portId": "parent-in"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                336
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-1"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1576,
                16
              ]
            },
            {
              "id": "palletizing1",
              "kind": "Palletizing",
              "config": {},
              "inputs": [
                {
                  "id": "parentInPort"
                },
                {
                  "id": "childInPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "entityRouter1",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 5
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                1056,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 6
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                1056,
                516
              ],
              "flipIO": true
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                1316,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort3",
              "output": "outPort",
              "to": "palletizing1",
              "input": "parentInPort"
            },
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort1"
            },
            {
              "from": "inPort2",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort2"
            },
            {
              "from": "entityRouter1",
              "output": "outPort1",
              "to": "palletizing1",
              "input": "childInPort"
            },
            {
              "from": "palletizing1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 3,
            "outPort": 1,
            "palletizing": 1,
            "entityRouter": 1,
            "process": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [],
        "flipIO": false
      },
      "title": "Equipment"
    },
    {
      "id": 7,
      "type": "factory/basic",
      "pos": [
        1071,
        263
      ],
      "size": [
        230,
        110
      ],
      "order": 9,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": 29,
          "portId": "in-1",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [
            14
          ],
          "slot_index": 0,
          "portId": "out-1",
          "channel": "entity"
        }
      ],
      "title": "Equipment",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-1"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-1"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1056,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 2
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                196
              ],
              "flipIO": true
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                796,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 1,
            "outPort": 1,
            "process": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [],
        "flipIO": false
      }
    },
    {
      "id": 14,
      "type": "factory/basic",
      "pos": [
        630.6415405273438,
        944
      ],
      "size": [
        230,
        110
      ],
      "order": 5,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": 21,
          "portId": "in-1",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [
            30
          ],
          "slot_index": 0,
          "portId": "out-1",
          "channel": "entity"
        }
      ],
      "title": "Equipment",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-1"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-1"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1056,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 2
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                196
              ],
              "flipIO": true
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                796,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 1,
            "outPort": 1,
            "process": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [],
        "flipIO": true
      }
    },
    {
      "id": 16,
      "type": "factory/basic",
      "pos": [
        289,
        660
      ],
      "size": [
        230,
        110
      ],
      "order": 13,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": 30,
          "portId": "in-1",
          "channel": "entity"
        },
        {
          "name": "inPort2",
          "type": "entity",
          "link": 22,
          "portId": "in-2",
          "channel": "entity"
        },
        {
          "name": "inPort3",
          "type": "entity",
          "link": 25,
          "portId": "in-3",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [],
          "portId": "out-1",
          "channel": "entity"
        },
        {
          "name": "outPort2",
          "type": "entity",
          "links": [
            23
          ],
          "slot_index": 1,
          "portId": "out-2",
          "channel": "entity"
        },
        {
          "name": "outPort3",
          "type": "entity",
          "links": [
            24
          ],
          "slot_index": 2,
          "portId": "out-3",
          "channel": "entity"
        }
      ],
      "title": "Transport Route",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-1"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "inPort2",
              "kind": "inPort",
              "config": {
                "portId": "in-2"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                176
              ]
            },
            {
              "id": "inPort3",
              "kind": "inPort",
              "config": {
                "portId": "in-3"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                336
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-2"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1836,
                16
              ]
            },
            {
              "id": "outPort2",
              "kind": "outPort",
              "config": {
                "portId": "out-3"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1836,
                176
              ]
            },
            {
              "id": "entityRouter1",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                16
              ]
            },
            {
              "id": "palletizing1",
              "kind": "Palletizing",
              "config": {},
              "inputs": [
                {
                  "id": "parentInPort"
                },
                {
                  "id": "childInPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                1056,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 0.5
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                926,
                516
              ],
              "flipIO": true
            },
            {
              "id": "entityRouter2",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "type-carrier-1"
                },
                {
                  "id": "outPort2",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                1576,
                176
              ]
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                1316,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort2",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort1"
            },
            {
              "from": "inPort3",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort2"
            },
            {
              "from": "entityRouter1",
              "output": "outPort1",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "palletizing1",
              "input": "parentInPort"
            },
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "palletizing1",
              "input": "childInPort"
            },
            {
              "from": "palletizing1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "entityRouter2",
              "input": "inPort1"
            },
            {
              "from": "entityRouter2",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "entityRouter2",
              "output": "outPort2",
              "to": "outPort2",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 3,
            "outPort": 2,
            "entityRouter": 2,
            "process": 1,
            "palletizing": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [],
        "flipIO": true,
        "initialFlowNodeId": "entityRouter1"
      }
    },
    {
      "id": 15,
      "type": "factory/basic",
      "pos": [
        896.7410888671875,
        945
      ],
      "size": [
        230,
        110
      ],
      "order": 2,
      "inputs": [],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [
            21
          ],
          "slot_index": 0,
          "portId": "out-1",
          "channel": "entity",
          "flowManaged": true
        }
      ],
      "title": "Source",
      "properties": {
        "basicNodeVersion": 3,
        "role": "source",
        "flow": {
          "version": 2,
          "nodes": [],
          "links": [],
          "counters": {}
        },
        "initialContents": [],
        "flipIO": true,
        "source": {
          "entries": [
            {
              "typeId": "type-a",
              "count": 1,
              "children": []
            },
            {
              "typeId": "type-b",
              "count": 1,
              "children": []
            }
          ],
          "intervalSec": 0,
          "repeat": true
        }
      }
    },
    {
      "id": 11,
      "type": "factory/basic",
      "pos": [
        600,
        657
      ],
      "size": [
        230,
        110
      ],
      "order": 11,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": null,
          "portId": "in-1",
          "channel": "entity"
        },
        {
          "name": "inPort2",
          "type": "entity",
          "link": 11,
          "portId": "in-2",
          "channel": "entity"
        },
        {
          "name": "inPort3",
          "type": "entity",
          "link": 26,
          "portId": "in-3",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [],
          "portId": "out-1",
          "channel": "entity"
        },
        {
          "name": "outPort2",
          "type": "entity",
          "links": [
            22
          ],
          "slot_index": 1,
          "portId": "out-2",
          "channel": "entity"
        },
        {
          "name": "outPort3",
          "type": "entity",
          "links": [
            25
          ],
          "slot_index": 2,
          "portId": "out-3",
          "channel": "entity"
        }
      ],
      "title": "Transport Route",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-2"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "inPort2",
              "kind": "inPort",
              "config": {
                "portId": "in-3"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                176
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-2"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1576,
                16
              ]
            },
            {
              "id": "outPort2",
              "kind": "outPort",
              "config": {
                "portId": "out-3"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1576,
                176
              ]
            },
            {
              "id": "entityRouter1",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 1
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 0.3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                356
              ],
              "flipIO": true
            },
            {
              "id": "entityRouter2",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "type-carrier-1"
                },
                {
                  "id": "outPort2",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                1316,
                176
              ]
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                1056,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort1"
            },
            {
              "from": "inPort2",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort2"
            },
            {
              "from": "entityRouter1",
              "output": "outPort1",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "entityRouter2",
              "input": "inPort1"
            },
            {
              "from": "entityRouter2",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "entityRouter2",
              "output": "outPort2",
              "to": "outPort2",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 2,
            "outPort": 2,
            "entityRouter": 2,
            "process": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [],
        "flipIO": true,
        "initialFlowNodeId": "entityRouter1"
      }
    },
    {
      "id": 4,
      "type": "factory/basic",
      "pos": [
        -14,
        661
      ],
      "size": [
        230,
        110
      ],
      "order": 8,
      "inputs": [
        {
          "name": "inPort1",
          "type": "entity",
          "link": null,
          "portId": "in-1",
          "channel": "entity"
        },
        {
          "name": "inPort2",
          "type": "entity",
          "link": 23,
          "portId": "in-2",
          "channel": "entity"
        },
        {
          "name": "inPort3",
          "type": "entity",
          "link": 24,
          "portId": "in-3",
          "channel": "entity"
        }
      ],
      "outputs": [
        {
          "name": "outPort1",
          "type": "entity",
          "links": [],
          "portId": "out-1",
          "channel": "entity"
        },
        {
          "name": "outPort2",
          "type": "entity",
          "links": [
            17
          ],
          "portId": "out-2",
          "channel": "entity"
        },
        {
          "name": "outPort3",
          "type": "entity",
          "links": [],
          "portId": "out-3",
          "channel": "entity"
        }
      ],
      "title": "Route R2",
      "properties": {
        "basicNodeVersion": 3,
        "role": "equipment",
        "flow": {
          "version": 2,
          "nodes": [
            {
              "id": "inPort1",
              "kind": "inPort",
              "config": {
                "portId": "in-2"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                16
              ]
            },
            {
              "id": "inPort2",
              "kind": "inPort",
              "config": {
                "portId": "in-3"
              },
              "inputs": [],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                16,
                176
              ]
            },
            {
              "id": "outPort1",
              "kind": "outPort",
              "config": {
                "portId": "out-2"
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [],
              "pos": [
                1316,
                16
              ]
            },
            {
              "id": "entityRouter1",
              "kind": "entityRouter",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1",
                  "typeId": "anyType"
                }
              ],
              "pos": [
                276,
                16
              ]
            },
            {
              "id": "process1",
              "kind": "process",
              "config": {
                "seconds": 1
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                16
              ]
            },
            {
              "id": "recovery1",
              "kind": "recovery",
              "config": {
                "seconds": 0.3
              },
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                796,
                356
              ],
              "flipIO": true
            },
            {
              "id": "join1",
              "kind": "join",
              "config": {},
              "inputs": [
                {
                  "id": "inPort1"
                },
                {
                  "id": "inPort2"
                }
              ],
              "outputs": [
                {
                  "id": "outPort"
                }
              ],
              "pos": [
                536,
                16
              ]
            },
            {
              "id": "fork1",
              "kind": "fork",
              "config": {},
              "inputs": [
                {
                  "id": "inPort"
                }
              ],
              "outputs": [
                {
                  "id": "outPort1"
                },
                {
                  "id": "outPort2"
                }
              ],
              "pos": [
                1056,
                16
              ]
            }
          ],
          "links": [
            {
              "from": "inPort1",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort1"
            },
            {
              "from": "inPort2",
              "output": "outPort",
              "to": "entityRouter1",
              "input": "inPort2"
            },
            {
              "from": "entityRouter1",
              "output": "outPort1",
              "to": "join1",
              "input": "inPort1"
            },
            {
              "from": "process1",
              "output": "outPort",
              "to": "fork1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort1",
              "to": "outPort1",
              "input": "inPort"
            },
            {
              "from": "join1",
              "output": "outPort",
              "to": "process1",
              "input": "inPort"
            },
            {
              "from": "fork1",
              "output": "outPort2",
              "to": "recovery1",
              "input": "inPort"
            },
            {
              "from": "recovery1",
              "output": "outPort",
              "to": "join1",
              "input": "inPort2"
            }
          ],
          "counters": {
            "inPort": 2,
            "outPort": 1,
            "entityRouter": 1,
            "process": 1,
            "recovery": 1,
            "join": 1,
            "fork": 1
          }
        },
        "initialContents": [
          {
            "typeId": "type-carrier-2",
            "quantity": 1,
            "load": "empty",
            "children": []
          }
        ],
        "flipIO": true,
        "initialFlowNodeId": "entityRouter1"
      }
    },
    {
      "id": 18,
      "type": "factory/basic",
      "title": "Assembly parent 17",
      "pos": [
        617,
        410.8999938964844
      ],
      "size": [
        230,
        110
      ],
      "inputs": [],
      "outputs": [
        {
          "name": "outPort1",
          "portId": "out-1",
          "type": "entity",
          "channel": "entity",
          "links": [
            31
          ]
        }
      ],
      "properties": {
        "basicNodeVersion": 3,
        "role": "source",
        "flow": {
          "version": 2,
          "nodes": [],
          "links": [],
          "counters": {}
        },
        "source": {
          "entries": [
            {
              "typeId": "assembly-17",
              "count": 1
            }
          ],
          "intervalSec": 0,
          "repeat": true
        },
        "initialContents": []
      }
    }
  ],
  "links": [
    [
      6,
      1,
      0,
      6,
      0,
      0
    ],
    [
      11,
      2,
      1,
      11,
      1,
      0
    ],
    [
      14,
      7,
      0,
      3,
      0,
      0
    ],
    [
      15,
      10,
      1,
      13,
      1,
      0
    ],
    [
      16,
      13,
      1,
      2,
      1,
      0
    ],
    [
      17,
      4,
      1,
      10,
      1,
      0
    ],
    [
      18,
      13,
      2,
      2,
      3,
      0
    ],
    [
      19,
      10,
      3,
      13,
      2,
      0
    ],
    [
      20,
      6,
      0,
      10,
      2,
      0
    ],
    [
      21,
      15,
      0,
      14,
      0,
      0
    ],
    [
      22,
      11,
      1,
      16,
      1,
      0
    ],
    [
      23,
      16,
      1,
      4,
      1,
      0
    ],
    [
      24,
      16,
      2,
      4,
      2,
      0
    ],
    [
      25,
      11,
      2,
      16,
      2,
      0
    ],
    [
      26,
      2,
      3,
      11,
      2,
      0
    ],
    [
      27,
      2,
      0,
      17,
      0,
      0
    ],
    [
      28,
      2,
      2,
      17,
      1,
      0
    ],
    [
      29,
      17,
      0,
      7,
      0,
      0
    ],
    [
      30,
      14,
      0,
      16,
      0,
      0
    ],
    [
      31,
      18,
      0,
      17,
      2,
      "entity"
    ]
  ],
  "groups": [],
  "version": 0.4,
  "__factSimEntityModel": {
    "schemaVersion": 3,
    "types": [
      {
        "typeId": "type-a",
        "name": "A",
        "subtype": "",
        "tags": [
          "migrated"
        ],
        "capacity": 0,
        "allowedContentTypeIds": [],
        "defaultAttributes": {}
      },
      {
        "typeId": "type-b",
        "name": "B",
        "subtype": "",
        "tags": [
          "migrated"
        ],
        "capacity": 0,
        "allowedContentTypeIds": [],
        "defaultAttributes": {}
      },
      {
        "typeId": "type-carrier-1",
        "name": "Carrier-1",
        "subtype": "Carrier",
        "tags": [
          "migrated"
        ],
        "capacity": 2,
        "allowedContentTypeIds": [
          "type-a",
          "type-b"
        ],
        "defaultAttributes": {},
        "appearance": {
          "animation3d": "agv"
        }
      },
      {
        "typeId": "type-carrier-2",
        "name": "Carrier-2",
        "subtype": "Carrier",
        "tags": [
          "migrated"
        ],
        "capacity": 5,
        "allowedContentTypeIds": [
          "type-a",
          "type-b"
        ],
        "defaultAttributes": {},
        "appearance": {
          "animation3d": "agv"
        }
      },
      {
        "typeId": "assembly-17",
        "name": "Assembly 17",
        "capacity": 2,
        "allowedContentTypeIds": [
          "type-a",
          "type-b",
          "type-carrier-1",
          "type-carrier-2"
        ],
        "defaultAttributes": {},
        "tags": [],
        "subtype": ""
      }
    ]
  },
  "__factSimFormat": 2,
  "extra": {
    "syncroGroups": [],
    "syncroGroupSequence": 0
  }
};})(window);
