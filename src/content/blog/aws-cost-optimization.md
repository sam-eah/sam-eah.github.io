---
title: 'AWS cost optimization'
description: ''
pubDate: 'Jan 05 2024'
tags: [aws, devops, python]
heroImage: '/covers/aws-cost-optimization.svg'
---

We're going to use a Lambda function to manage the lifecycle of our AWS resources and automatically turn them off during night time to reduce unnecessary costs.

Since the same lifecycle actions need to be applied to different types of resources (ASG, EC2, RDS, Redshift, etc.), this is a good opportunity to create a common abstraction instead of duplicating the logic for each service.

Each resource type will expose the same set of operations through a resource handler:

* a method to fetch its resources based on tags and configuration
* a method to start resources
* a method to stop resources
* a method to update the tag indicating the next action to execute
* a method to transform resources into readable data for status reporting, logging, and debugging

Rather than relying on inheritance, each resource handler will be created through a factory function that injects the required AWS client and returns a collection of operations.

This approach keeps the lifecycle logic generic while allowing each AWS service to provide its own implementation details.

The resulting flow becomes:

1. Fetch resources matching the requested action
2. Apply the lifecycle operation (start/stop)
3. Update the resource tag with the next expected action
4. Return a readable representation when required

This design gives us:

* explicit data flow instead of hidden mutable state
* easier testing through dependency injection
* simpler addition of new AWS resource types
* less coupling compared to a traditional inheritance-based hierarchy

codebase: https://github.com/sam-eah/tf_resources

`resource_handler.py`

```py
from dataclasses import dataclass
from typing import Callable, Any, Optional

Resource = dict[str, Any]

@dataclass(frozen=True)
class ResourceHandler:
    format: str
    fetch: Callable[[Optional[str]], list[Resource]]
    start: Callable[[list[Resource]], list[Resource]]
    stop: Callable[[list[Resource]], list[Resource]]
    tag: Callable[[list[Resource], str], list[Resource]]
    to_list: Callable[[list[Resource]], list[dict]]

```

Utility functions

`utils.py`

```py
import os
import boto3

ACTION_TAG_KEY = "next_action"

LAMBDA_PROJECT_TAG_KEY = "project"
LAMBDA_ENVIRONMENT_TAG_KEY = "environment"

LAMBDA_PROJECT_TAG_VALUE = os.environ["LAMBDA_PROJECT_TAG_VALUE"]
LAMBDA_ENVIRONMENT_TAG_VALUE = os.environ["LAMBDA_ENVIRONMENT_TAG_VALUE"]

BASE_FILTERS = [
    {
        'Name': f"tag:{LAMBDA_PROJECT_TAG_KEY}",
                'Values': [os.environ['LAMBDA_PROJECT_TAG_VALUE']]
    },
    {
        'Name': f"tag:{LAMBDA_ENVIRONMENT_TAG_KEY}",
                'Values': [os.environ['LAMBDA_ENVIRONMENT_TAG_VALUE']]
    },
]

BASE_FILTERS_RDS = [
    {
        'Key': LAMBDA_PROJECT_TAG_KEY,
                'Value': os.environ['LAMBDA_PROJECT_TAG_VALUE']
    },
    {
        'Key': LAMBDA_ENVIRONMENT_TAG_KEY,
                'Value': os.environ['LAMBDA_ENVIRONMENT_TAG_VALUE']
    },
]

CURRENT_REGION = boto3.session.Session().region_name # type: ignore
ACCOUNT_ID = boto3.client("sts").get_caller_identity()["Account"]

def tag_list_contains_all_required_tags(tag_list, required_tags):
    return all(
        item in tag_list_transform(tag_list)
        for item in tag_list_transform(required_tags)
    )


def tag_list_transform(tag_list):
    return [f"{tag['Key']}:{tag['Value']}" for tag in tag_list]
```

### AutoScaling groups

For Autoscaling groups, we'll need to have an environment variable with the min, max and desired capacity when running. We can pass this variable to the lambda.

`asg.py`

```py
from src.resource_handler import ResourceHandler
import json
import os
from typing import Optional

from src.utils import ACTION_TAG_KEY, BASE_FILTERS


ASG_LIST = json.loads(os.environ["ASG_LIST"])

def make_asg_resource(asg):

    def fetch(tag: Optional[str] = None) -> list:
        """
        list of ASG resources with given tag and meeting the filter requirements
        """
        filters = BASE_FILTERS + (
            [{"Name": f"tag:{ACTION_TAG_KEY}", "Values": [tag]}] if tag else []
        )
        response = asg.describe_auto_scaling_groups(Filters=filters)
        print(f"ASG with tags {filters}:", response)
        if response is None:
            print("an error occured getting the asg resources")
            return []
        return response["AutoScalingGroups"]

    def tag(resources: list, next_tag: str):
        for resource in resources:
            response = asg.create_or_update_tags(
                Tags=[
                    {
                        "ResourceType": "auto-scaling-group",  # these 2 properties are required despite not being marked as such in boto3 doc
                        "PropagateAtLaunch": True,
                        "ResourceId": resource["AutoScalingGroupName"],
                        "Key": ACTION_TAG_KEY,
                        "Value": next_tag,
                    },
                ],
            )
            if response["ResponseMetadata"]["HTTPStatusCode"] != 200:
                print(f"An error occured tagging ASG {resource['AutoScalingGroupName']}.")
                return resources
            print(f"Tagged ASG {resource['AutoScalingGroupName']} : {next_tag}.")
        return resources

    def start(resources: list):
        for resource in resources:
            # find this resource in the lambda env variable list of dict
            var_dict = next(
                item
                for item in ASG_LIST
                if item["name"] == resource["AutoScalingGroupName"]
            )
            response = asg.update_auto_scaling_group(
                AutoScalingGroupName=resource["AutoScalingGroupName"],
                MinSize=var_dict["min"],
                MaxSize=var_dict["max"],
                DesiredCapacity=var_dict["desired"],
            )
            if response["ResponseMetadata"]["HTTPStatusCode"] != 200:
                print(f"An error occured trying to set ASG {resource['AutoScalingGroupName']} capcacity to {var_dict['desired']}.")
                return resources
            print(f"Set ASG {resource['AutoScalingGroupName']} capcacity to {var_dict['desired']}, instances should be starting.")
        return resources

    def stop(resources):
        for resource in resources:
            response = asg.update_auto_scaling_group(
                AutoScalingGroupName=resource["AutoScalingGroupName"],
                MinSize=0,
                MaxSize=0,
                DesiredCapacity=0,
            )
            if response["ResponseMetadata"]["HTTPStatusCode"] != 200:
                print(f"An error occured trying to set ASG {resource['AutoScalingGroupName']} capcacity to 0.")
                return resources
            print(f"Set ASG {resource['AutoScalingGroupName']} capacity to 0, {len(resource['Instances'])} instances should be stopping.")
        return resources

    
    return ResourceHandler(
        format="ASG",
        fetch=fetch,
        start=start,
        stop=stop,
        tag=tag,
        to_list=lambda resources: [{
            'auto_scaling_group_name': resource['AutoScalingGroupName'],
            'current_capacity': len(resource['Instances']),
            'next_action': next(tag['Value'] for tag in resource['Tags'] if tag['Key'] == ACTION_TAG_KEY),
        } for resource in resources]
    )
```

### RDS

RDS resources

`rds.py`

```py

import time
from typing import Optional

from src.utils import ACTION_TAG_KEY, BASE_FILTERS_RDS
from src.resource_handler import ResourceHandler
from src.utils import tag_list_contains_all_required_tags


def make_rds_resource(rds):

    def fetch(tag: Optional[str] = None):
        filters = BASE_FILTERS_RDS + (
            [{"Key": ACTION_TAG_KEY, "Value": tag}] if tag else []
        )
        response = rds.describe_db_clusters()
        # tag filters don't work for rds, so we do it afterwards
        if response is None:
            print("an error occured getting the rds resources")
            return []
        filtered_response = [
            dbcluster
            for dbcluster in response["DBClusters"]
            if tag_list_contains_all_required_tags(dbcluster["TagList"], filters)
        ]
        print(f"DB clusters with tags {filters}:", filtered_response)
        return filtered_response
        

    def tag(resources: list, next_tag: str):
        for resource in resources:
            response = rds.add_tags_to_resource(
                ResourceName=resource["DBClusterArn"],
                Tags=[
                    {
                        "Key": ACTION_TAG_KEY,
                        "Value": next_tag,
                    },
                ],
            )
            if response["ResponseMetadata"]["HTTPStatusCode"] == 200:
                print(f"Tagged DB cluster {resource['DBClusterArn']} : {next_tag}")
            else:
                print(f"An error occured tagging DB cluster {resource['DBClusterArn']}")
        return resources

    def _waitForDesiredSatus(resources, status: str):
        """
        Better not to use, db cluster take ~15min to start/stop
        """
        while any(resource["Status"] != status for resource in resources):
            print(f"Waiting for all db clusters to be {status}...")
            time.sleep(10)
            resources = fetch()
            print(f"DB clusters: {resources}")
        print(f"all db clusters are {status}!")

    def start_resources(resources):
        for resource in resources:
            if resource['Status'] == "available":
                print(f"RDS cluster {resource['DBClusterIdentifier']} is already available.")
                return resources
            response = rds.start_db_cluster(
                DBClusterIdentifier=resource["DBClusterIdentifier"]
            )
            if response["ResponseMetadata"]["HTTPStatusCode"] != 200:
                print(f"An error occured trying to start RDS cluster {resource['DBClusterIdentifier']}.")
                return resources 
            print(f"RDS cluster {resource['DBClusterIdentifier']} is starting.")
            # _waitForDesiredSatus("available")
        return resources

    def stop_resources(resources):
        for resource in resources:
            if resource['Status'] == "stopped":
                print(f"RDS cluster {resource['DBClusterIdentifier']} is already stopped.")
                return resources
            response = rds.stop_db_cluster(
                DBClusterIdentifier=resource["DBClusterIdentifier"]
            )
            if response["ResponseMetadata"]["HTTPStatusCode"] != 200:
                print(f"An error occured trying to stop RDS cluster {resource['DBClusterIdentifier']}.")
                return resources
            print(f"RDS cluster {resource['DBClusterIdentifier']} is stopping.")
            # _waitForDesiredSatus("stopped")
        return resources


    return ResourceHandler(
          format="RDS",
          fetch=fetch,
          start=start_resources,
          stop=stop_resources,
          tag=tag,
          to_list=lambda resources: [{
            'cluster_id': resource['DBClusterIdentifier'],
            'status': resource['Status'],
            'next_action': next(tag['Value'] for tag in resource['TagList'] if tag['Key'] == ACTION_TAG_KEY),
        } for resource in resources],
      )
```

### EC2

`ec2.py`

```py
from typing import Optional

from src.utils import ACTION_TAG_KEY, BASE_FILTERS
from src.resource_handler import ResourceHandler


EC2_STATES_CODE = {
    "0": "pending",
    "16": "running",
    "32": "shutting-down",
    "48": "terminated",
    "64": "stopping",
    "80": "stopped",
}

def make_ec2_resource(ec2):

    def fetch(tag: Optional[str] = None):
        """
        list of EC2 resources with given tag and meeting the filter requirements
        """
        filters = BASE_FILTERS + (
            [{"Name": f"tag:{ACTION_TAG_KEY}", "Values": ([tag] if tag else ["*"])}]
        )
        print("fetching EC2 with following tags:", filters)
        response = ec2.describe_instances(Filters=filters)
        print(response)
        if response:
            instances = []
            for reservation in response["Reservations"]:
                for instance in reservation["Instances"]:
                    instances.append(instance)
            return instances
        print("an error occured getting the EC2 resources")
        return []

    def tag(resources: list, next_tag: str):
        if len(resources) > 0:
            instanceIds=[instance["InstanceId"] for instance in resources]
            response = ec2.create_tags(
                Resources=instanceIds,
                Tags=[{"Key": ACTION_TAG_KEY, "Value": next_tag}]
            )
            print(response)
            print(f"Tagged instances {instanceIds} with {next_tag}")
        else:
            print("nothing to tag.")
        return resources

    def start(resources: list):
        if len(resources) > 0:
            instanceIds=[instance["InstanceId"] for instance in resources]
            ec2.start_instances(InstanceIds=instanceIds)
            print(f"started: {instanceIds}")
        else:
            print("no instance to start")
        return resources

    def stop(resources: list):
        if len(resources) > 0:
            instanceIds=[instance["InstanceId"] for instance in resources]
            ec2.stop_instances(InstanceIds=instanceIds)
            print(f"stopped: {instanceIds}")
        else:
            print("no instance to stop")
        return resources

    return ResourceHandler(
        format="EC2",
        fetch=fetch,
        start=start,
        stop=stop,
        tag=tag,
        to_list=lambda resources: [{
            'instance_id': resource['InstanceId'],
            'state': EC2_STATES_CODE[str(resource['State']['Code'])],
            'next_action': next(tag['Value'] for tag in resource['Tags'] if tag['Key'] == ACTION_TAG_KEY),
        } for resource in resources]
    )
        
```

### Redshift cluster

`rs.py`

```py

import time
from typing import Optional

from src.resource_handler import ResourceHandler
from src.utils import ACTION_TAG_KEY, LAMBDA_ENVIRONMENT_TAG_KEY, LAMBDA_PROJECT_TAG_KEY, CURRENT_REGION, ACCOUNT_ID, LAMBDA_PROJECT_TAG_VALUE, LAMBDA_ENVIRONMENT_TAG_VALUE


def make_rs_resource(rs):
    
    def _is_running(redshift_id):
        response = rs.describe_clusters(ClusterIdentifier=redshift_id)
        for cluster in response["Clusters"]:
            cluster_status = cluster["ClusterStatus"]
            if "available" not in cluster_status:
                print(f"redshift {redshift_id} in {cluster_status} state instead of running state")
                return False
        return True


    def _is_stopped(redshift_id):
        response = rs.describe_clusters(ClusterIdentifier=redshift_id)
        for cluster in response["Clusters"]:
            cluster_status = cluster["ClusterStatus"]
            if "paused" != cluster_status:
                print(f"redshift {redshift_id} in {cluster_status} state instead of stopped state")
                return False
        return True
    
    def fetch(tag: Optional[str] = None) -> list:
        """
        list of redshift resources with given tag and meeting the filter requirements
        """
        response = rs.describe_clusters(
            TagKeys=[LAMBDA_PROJECT_TAG_KEY, LAMBDA_ENVIRONMENT_TAG_KEY],
            TagValues=[
                LAMBDA_PROJECT_TAG_VALUE,
                LAMBDA_ENVIRONMENT_TAG_VALUE,
            ],
        )

        return [
            cluster
            for cluster in response["Clusters"]
            if (
                any(
                    tag["Key"] == LAMBDA_PROJECT_TAG_KEY
                    and tag["Value"] == LAMBDA_PROJECT_TAG_VALUE
                    for tag in cluster["Tags"]
                )
                and any(
                    tag["Key"] == LAMBDA_ENVIRONMENT_TAG_KEY
                    and tag["Value"] == LAMBDA_ENVIRONMENT_TAG_VALUE
                    for tag in cluster["Tags"]
                )
                and any(
                    tag["Key"] == ACTION_TAG_KEY
                    and (tag["Value"] == tag if tag else True)
                    for tag in cluster["Tags"]
                )
            )
        ]

    def tag(resources, next_tag: str):
        for resource in resources:
            response = rs.create_tags(
                ResourceName=f"arn:aws:redshift:{CURRENT_REGION}:{ACCOUNT_ID}:cluster:{resource['ClusterIdentifier']}",
                Tags=[{"Key": ACTION_TAG_KEY, "Value": next_tag}],
            )
            print(response)
            print(f"Tagged Redshift cluster {resource['ClusterIdentifier']} with {next_tag}")
        return resources

    def start(resources):
        for resource in resources:
            redshift_id = resource["ClusterIdentifier"]
            started = _is_running(redshift_id)
            while not started:
                try:
                    rs.resume_cluster(ClusterIdentifier=redshift_id)
                    print("cluster started")
                    started = True
                except:
                    print("An exception occurred when starting the Redshift cluster. Starting again in 5 seconds.")
                    time.sleep(5)
                    started = _is_running(redshift_id)

            print(f"started: {redshift_id}")
        if not resources:
            print("no redshift cluster to start")
        return resources

    def stop(resources):
        for resource in resources:
            redshift_id = resource["ClusterIdentifier"]
            stopped = _is_stopped(redshift_id)
            while not stopped:
                try:
                    rs.pause_cluster(ClusterIdentifier=redshift_id)
                    print("cluster stopped")
                    stopped = True
                except:
                    print("An exception occurred when stopping the Redshift cluster. Stopping again in 5 seconds.")
                    time.sleep(5)
                    stopped = _is_stopped(redshift_id)

            print(f"stopped: {redshift_id}")
        if not resources:
            print("no redshift cluster to stop")
        return resources


    return ResourceHandler(
        format="RS",
        fetch=fetch,
        start=start,
        stop=stop,
        tag=tag,
        to_list=lambda resources: [{
            'cluster_id': resource['ClusterIdentifier'],
            'cluster_status': resource['ClusterStatus'],
            'next_action': next(tag['Value'] for tag in resource['Tags'] if tag['Key'] == ACTION_TAG_KEY),
        } for resource in resources],
    )
```

### Cloudwatch alarms

`cw.py`

```py

from src.utils import ACTION_TAG_KEY, BASE_FILTERS_RDS
from src.resource_handler import ResourceHandler
from src.utils import tag_list_contains_all_required_tags


def make_cw_resource(cw):

    def fetch(self):
        filters = BASE_FILTERS_RDS + (
            [{"Key": ACTION_TAG_KEY, "Value": self.tag}] if self.tag else []
        )
        paginator = cw.get_paginator('describe_alarms')
        page_iterator = paginator.paginate(
            AlarmTypes=["MetricAlarm"],
        )
        # tag filters are not available for cw, so we do it ourself
        filtered_response = []

        for page in page_iterator:
            alarms = page["MetricAlarms"]
            print(f"found {len(alarms)} alarms")

            for alarm in alarms:
                try:
                    # this method will error for alarms outside of the project (because of the iam policy)
                    response = cw.list_tags_for_resource(ResourceARN=alarm["AlarmArn"])
                    tags = response["Tags"]
                    if tag_list_contains_all_required_tags(tags, filters) and ACTION_TAG_KEY in [tag["Key"] for tag in tags]:
                        alarm["Tags"] = tags
                        filtered_response.append(alarm)
                except Exception as e:
                    pass
        print(f"CW alarms with tags {filters}:", filtered_response)
        self.resources = filtered_response
        return self

    def tag(self, next_tag):
        for resource in self.resources:
            response = cw.tag_resource(
                ResourceARN=resource["AlarmArn"],
                Tags=[
                    {
                        "Key": ACTION_TAG_KEY,
                        "Value": next_tag,
                    },
                ],
            )
            if response["ResponseMetadata"]["HTTPStatusCode"] == 200:
                print(f"Tagged CW alarm {resource['AlarmArn']} : {next_tag}.")
            else:
                print(f"An error occured tagging ASG {resource['AlarmArn']}.")
        self.tag = next_tag
        return self

    def start(self):
        if len(self.resources) > 0:
            alarmNames = [alarm["AlarmName"] for alarm in self.resources]
            response = cw.enable_alarm_actions(AlarmNames=alarmNames)
            if response["ResponseMetadata"]["HTTPStatusCode"] == 200:
                print(f"Enabled CW alarms {alarmNames}.")
            else:
                print(f"An error occured trying to enable alarms {alarmNames}.")
        else:
            print("nothing to do.")
        return self

    def stop(self):
        if len(self.resources) > 0:
            alarmNames = [alarm["AlarmName"] for alarm in self.resources]
            response = cw.disable_alarm_actions(AlarmNames=alarmNames)
            if response["ResponseMetadata"]["HTTPStatusCode"] == 200:
                print(f"Disabled CW alarms {alarmNames}.")
            else:
                print(f"An error occured trying to disable alarms {alarmNames}.")
        else:
            print("nothing to do.")
        return self

    return ResourceHandler(
        format="CW",
        fetch=fetch,
        start=start,
        stop=stop,
        tag=tag,
        to_list=lambda resources: [{
            'name': resource['AlarmName'],
            'actions_enabled': resource["ActionsEnabled"],
            'next_action': next(tag['Value'] for tag in resource['Tags'] if tag['Key'] == ACTION_TAG_KEY),
        } for resource in resources]
    )
```

## Lambda handler

```py
import argparse
import boto3
from src.asg import make_asg_resource
from src.cw import make_cw_resource
from src.ec2 import make_ec2_resource
from src.rds import make_rds_resource
from src.rs import make_rs_resource


cloudwatch = boto3.client("cloudwatch")
autoscaling = boto3.client("autoscaling")
rds = boto3.client("rds")
ec2 = boto3.client("ec2")
redshift = boto3.client("redshift")

RESOURCE_GROUPS = [
    make_cw_resource(cloudwatch),
    make_asg_resource(autoscaling),
    make_rds_resource(rds),
    make_ec2_resource(ec2),
    make_rs_resource(redshift),
]

def start():
    for resource_group in RESOURCE_GROUPS:
        resources = resource_group.fetch("start")
        resources = resource_group.start(resources)
        resources = resource_group.tag(resources, "stop")

    return {
        "message": "All done. resources started. It Will take 10 to 15 minutes before all and up and running."
    }

def stop():
    for resource_group in RESOURCE_GROUPS:
        resources = resource_group.fetch("stop")
        resources = resource_group.stop(resources)
        resources = resource_group.tag(resources, "start")

    return {
        "message": "All done. resources stopped. It Will take 10 to 15 minutes before all is shutdown."
    }

def get_status():
    res = [{
        resource_group.format: resource_group.to_list(resource_group.fetch(None))
    } for resource_group in RESOURCE_GROUPS]

    return {
        "statusCode": 200,
        "headers": {
            "Content-Type": "application/json"
        },
        "body": res
    } 

ACTIONS = {
    "start": start,
    "stop": stop,
    "get_status": get_status,
}


def lambda_handler(event, context):
    print(event)
    action = event["action"]

    handler = ACTIONS.get(action)

    if not handler:
        return {
            "error": f'action "{action}" not defined. only valid actions are: {ACTIONS.keys()}'
        }
    print(f"starting {action} action")

    return handler()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "command",
        choices=ACTIONS.keys(),
    )
    args = parser.parse_args()
    lambda_handler({"action": args.command}, {})
```

```hcl
locals {
  lambda_start_stop_output_path = "${path.module}/lambdas_output/start_stop_lambda.zip"
}

data "archive_file" "lambda_start_stop" {
  count       = var.environment == "prd" ? 0 : 1
  type        = "zip"
  source_dir  = "${path.module}/lambdas/start_stop_resources"
  excludes    = ["${path.module}/lambdas/start_stop_resources/__pycache__"]
  output_path = local.lambda_start_stop_output_path
}

resource "aws_cloudwatch_log_group" "lambda_logs_start_stop" {
  count             = var.environment == "prd" ? 0 : 1
  name              = "lambda_logs_start_stop"
  retention_in_days = var.environment == "prd" ? 1827 : 7
  #TODO - encrypt

  tags = merge(
    local.predefined_tags,
    { Name = "lambda_logs_start_stop" }
  )
  lifecycle {
    ignore_changes = [
      tags["created_on"],
      tags["created_by"],
    ]
  }
}

resource "aws_lambda_function" "start_stop" {
  count         = var.environment == "prd" ? 0 : 1
  function_name = "start_stop"
  filename      = local.lambda_start_stop_output_path
  role          = aws_iam_role.lambda_start_stop[0].arn
  handler       = "start_stop_resources.lambda_handler"
  runtime       = "python3.9"
  timeout       = 900
  publish       = true
  environment {
    variables = {
      LAMBDA_PROJECT_TAG_KEY       = "project"
      LAMBDA_ENVIRONMENT_TAG_KEY   = "environment"
      LAMBDA_PROJECT_TAG_VALUE     = local.predefined_tags.project
      LAMBDA_ENVIRONMENT_TAG_VALUE = var.environment
      CW_ALARMS_PREFIX             = "cw_prefix"
      CW_ALARMS_TAG                = local.cw_alarms_to_be_updated_by_start_stop_tag_name
      # here json encoded list of ASG with their min max desired values
      ASG_LIST = jsonencode([for item in aws_autoscaling_group.this : {
        name    = item.name,
        max     = var.asg_max_instances,
        min     = var.asg_min_instances,
        desired = var.asg_min_instances,
      }])
    }
  }
  source_code_hash = try(filebase64sha256(local.lambda_start_stop_output_path), "")

  depends_on = [
    aws_cloudwatch_log_group.lambda_logs_start_stop,
    data.archive_file.lambda_start_stop,
  ]
  tags = merge(
    local.predefined_tags
    { Name = "start_stop" },
  )
  lifecycle {
    ignore_changes = [
      tags["created_on"],
      tags["created_by"],
    ]
  }
}

```
