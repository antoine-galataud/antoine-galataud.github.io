---
layout: post
title:  "Distributed computing with Hazelcast: part I"
date:   2014-12-14 10:00:00
categories: imdg hazelcast distributed
comments: true
published: false
---

## Context
Performance and scaling matter, and will matter more and more as amount of data stored grows and complexity of data processing increases. There are tools and techniques that drive away the need to continuously tune your SQL requests to gain 1 or 2 sec (and then lose 1 min again when there are 1 more million rows stored in your table and your query plan changes completely).
Embrassing new techniques requires a change of mentality, as I've discovered recently, and people are often reluctant to change. Often unconsciously: just listen how they think the design of a new software by reusing patterns they saw in the past, even if the problem and the volume of data are different.

Problem comes also from requirements definition in the early stages of a project: performance is often relegated in test phase, something that you only need to check and adjust a bit at the end of your development phase before releasing your software. Although I'm not a fan of performance-driven development (it can introduce biases by making developpers chose simplistic solutions and say no to important business requirements), performance should be a concern from the beginning to the end, in every steps.

It necessarily requires chosing patterns and tools quite early, as it is really costy to change an entire module/process when realizing it doesn't run as fast as expected. Tooling is about obvious things like storage, but also monitoring and benchmarking: I'm convinced they must be companions of all developpers in a team.

Scaling horizontally is something quite common nowadays, and sounds logical to many of us. But logical becomes natural only by practicing, testing, failing a few times.
6 months ago, I've introduced horizontal scaling and distributed computing in the projects I'm working for, with multiple workshops, hands on and talks, and I still hear "why do you use distributed tasks and caches for this? We can use a SQL cursor and fetch the entire data needed with paging..."
I won't discuss the pros and cons of different techniques. It just let me realize how difficult it is to make people change their habits and embrasse new concepts.

I've learned from past failures: if you need to introduce a change that will have a big impact, that can make a project fail or succeed, then make it as simple as possible, involve people from the start and communicate (ok, that's true for everything, but even more here).

Hazelcast, compared to other similars solutions, fits well in a project: simple API using Java standards (java.util, java.concurrent, ...), seamless integration, perfect deployment scheme. We've tested it and selected some of its features, and it's now our principal distributed computing tool for a project that is being run on databases with several GBs of data, huge batches, complex processes with multiple iterations over data.

In this post, I'll introduce Hazelcast and the way we integrated it. In part II, how we designed big caches (data design, warm-up, updates...) and heavy distributed jobs.

## About Hazelcast

Hazelcast has been founded in 2009, and they are releasing a community edition (Apache 2.0 licence) and an enterprise edition. I'll talk only about community edition, I haven't had the opportunity to test entreprise features, like off-heap or encryption.

The first thing that you notice is the ease of integration: you can put 1 jar as a dependency (we use 2 for Spring support), and you're done. With only few lines of configuration, Hazelcast will start when JVM starts, will try to discover other cluster members automatically using multicast (enabled by default) and join the cluster if one exists. 
There are plenty of examples of configuration and details about distributed objects and documentation is getting better and better over time, just check out how to setup a sample project from there: http://hazelcast.org/documentation/

## Wrapping API

Another very good thing is that Hazelcast proposes distributed objects implementations based on standard APIs, like <code>IMap</code> that is an extension of <code>java.util.Map</code>. This is very convenient for several reasons, but mostly for wrapping it and not exposing Hazelcast API everywhere in the code. Wrapping can be very lightweight, and it gives a first protection against costs of changing provider. We also use that to hide actual cache provider at runtime, so we can chose if we instantiate hazelcast objects (client has asked for a cluster), a local atlernative (<code>ConcurrentHashMap</code> from Java API - when setup says there is only one node) or a *NoOp* provider (caching is deactivated).

We've also used Spring cache abstraction because it provides an easy way to chose what cache provider to request at runtime.<br>
Then, there will be 2 ways to access cache: directly from the exposed maps, or through Spring with <code>@Cacheable</code> annotations (one can use JCache API, both Hazelcast and Spring supports it).<br>

Here is a basic sample of integrating Hazelcast with Spring and chosing cache provider from configuration.<br>
First we setup a basic hazelcast instance, thanks to Hazelcast's spring support:

~~~xml
<hz:hazelcast id="hazelcastInstance">
  <hz:config>
    <hz:instance-name>INSTANCE</hz:instance-name>
    <hz:group name="GROUP" password="PASS"/>
    <hz:network port="5002" port-auto-increment="true">
      <hz:join>
        <hz:multicast enabled="true" multicast-group="224.2.2.4" multicast-port="54326"/>
      </hz:join>
    </hz:network>
  </hz:config>
</hz:hazelcast>
~~~

In the same application context file, we can define cache management beans that will be used for Spring-related caching features:

~~~xml
<bean id="noOpCacheManager" class="org.springframework.cache.support.NoOpCacheManager"/>
<bean id="cacheManagerWrapper" class="com.sample.CacheManagerWrapper">
  <property name="dcManager" ref="dcManager"/>
  <property name="clusteringEnabled" value="${clustering.enabled}"/>
</bean>
<bean id="cacheFactory" class="com.sample.CacheManagerFactoryBean">
  <property name="noOpCacheManager" ref="noOpCacheManager"/>
  <property name="cacheManagerWrapper" ref="cacheManagerWrapper"/>
  <property name="cachingEnabled" value="${caching.enabled}"/>
</bean>
<bean id="cacheManager" factory-bean="cacheFactory" factory-method="getCacheManager"/>
<cache:annotation-driven cache-manager="cacheManager"/>
~~~

This section requires some explanations. The first bean is provided by spring for the unique purpose of deactivating caching. It is one of the 3 cache implementation options we propose.<br>
The second bean is responsible for wrapping what real implementation (hazelcast or local) will be used.<br>
Here is a sample:

~~~java
package com.sample;

import java.util.Collection;
import java.util.Collections;
import java.util.Map.Entry;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

import org.springframework.beans.factory.InitializingBean;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.concurrent.ConcurrentMapCache;
import org.springframework.util.Assert;

import com.hazelcast.core.IMap;
import com.hazelcast.spring.cache.HazelcastCache;

public class CacheManagerWrapper implements CacheManager, InitializingBean {

	DistributedComputingProvider dcManager;
	private final ConcurrentMap<String, Cache> caches = new ConcurrentHashMap<String, Cache>();
	private boolean clusteringEnabled;

	@Override
	public void afterPropertiesSet() throws Exception {
		Assert.notNull(dcManager);
		for (Entry<String, ConcurrentMap<Object, Object>> map : dcManager.getAllMaps().entrySet()) {
			if (clusteringEnabled)
				caches.put(map.getKey(), new HazelcastCache((IMap<Object, Object>) map.getValue()));
			else
				caches.put(map.getKey(), new ConcurrentMapCache(map.getKey(), map.getValue(), true));
		}
	}

	@Override
	public Cache getCache(String name) {
		Cache cache = caches.get(name);
		if (cache == null) {
			final ConcurrentMap<Object, Object> map = dcManager.getMap(name);
			cache = clusteringEnabled ? new HazelcastCache((IMap<Object, Object>) map) : new ConcurrentMapCache(name, map, true);
			final Cache currentCache = caches.putIfAbsent(name, cache);
			if (currentCache != null) {
				cache = currentCache;
			}
		}
		return cache;
	}

	@Override
	public Collection<String> getCacheNames() {
		return Collections.unmodifiableCollection(caches.keySet());
	}

	public void setDistributedComputingProvider(DistributedComputingProvider dcManager) {
		this.dcManager = dcManager;
	}

	public void setClusteringEnabled(boolean enabled) {
		this.clusteringEnabled = enabled;
	}
}
~~~

This code basically maintains a map of caches (refreshed when a node is started and there are already nodes alive), and returns the correct cache implementation depending on configuration (clustering enabled or not).<br>
Notice the calls to <code>dcManager</code>: it will be responsible for serving all maps, distributed or not, and is accessed directly or via spring caches; it's a central point that guarantees consistency and that map instances are the same whether you access them directly or not. The bean is defined later in the post.<br>
The second bean, <code>CacheManagerFactoryBean</code> just returns a NoOp or a real cache implementation, depending on <code>caching.enabled</code> configuration. Factory method can be something like:

~~~java
public CacheManager getCacheManager() {
	if (StringUtils.isEmpty(cachingEnabled) || !Boolean.valueOf(cachingEnabled))
		return noOpCacheManager;
	else
		return cacheManagerWrapper;
}
~~~

Finally we enable caching with the <code class="xml">&lt;cache:annotation-driven/&gt;</code> instruction and tell Spring where to find the correct implementation. <br>

Now, let's see a sample of <code>DistributedComputingProvider</code>. We already used <code>getAllMaps()</code> and <code>getMap(name)</code> in <code>CacheManagerWrapper</code>, so you know this bean will be responsible for serving distributed/local objects both through direct calls and through Spring cache abstraction. Here is a sample interface:

~~~java
package com.sample;

import java.util.concurrent.ConcurrentMap;

public interface DistributedComputingProvider {

  public<K,V> ConcurrentMap<K,V> getMap(String mapName);
		
  public<K,V> ConcurrentMap<String,ConcurrentMap<K,V>> getAllMaps();
}
~~~

and a sample implementation (using Spring annotations this time):

~~~java
@Component("dcManager")
public class DistributedComputingProviderImpl implements DistributedComputingProvider {

	@Autowired
	private HazelcastInstance hazelcastInstance;

	@Value("${clustering.enabled}")
	private boolean	clusteringEnabled;

	private ConcurrentMap<String, ConcurrentMap<?, ?>> maps = new ConcurrentHashMap<String, ConcurrentMap<?, ?>>();

	@SuppressWarnings({ "unchecked", "rawtypes" })
	@Override
	public <K, V> ConcurrentMap<K, V> getMap(String mapName) {
		if (clusteringEnabled)
			return hazelcastInstance.getMap(mapName);
		else {
			return getOrPutIfAbsent((ConcurrentMap) maps, mapName, new ConstructorFunction<ConcurrentMap<K, V>>() {
				public ConcurrentMap<K, V> createNew() {
					return new ConcurrentHashMap<K, V>();
				};
			});
		}
	}

	@SuppressWarnings({ "unchecked", "rawtypes" })
	@Override
	public ConcurrentMap<String, ConcurrentMap<?, ?>> getAllMaps() {
		if (clusteringEnabled) {
			Collection<DistributedObject> distributedObjects = hazelcastInstance.getDistributedObjects();
			ConcurrentMap<String, ConcurrentMap<?, ?>> distMaps = new ConcurrentHashMap<String, ConcurrentMap<?, ?>>();
			for (DistributedObject distributedObject : distributedObjects) {
				if (distributedObject instanceof IMap) {
					distMaps.put(((IMap) distributedObject).getName(), (IMap) distributedObject);
				}
			}
			return distMaps;
		} else {
			return this.maps;
		}
	}

	private <K, V> V getOrPutIfAbsent(ConcurrentMap<K, V> map, K key, ConstructorFunction<V> func) {
		V value = map.get(key);
		if (value == null) {
			value = func.createNew();
			V current = map.putIfAbsent(key, value);
			value = current == null ? value : current;
		}
		return value;
	}

	interface ConstructorFunction<V> {
		V createNew();
	}
}
~~~

This bean returns the correct map implementation depending on caching configuration (distributed or not). Thanks to Hazelcast, we're able to hide implementation behind Java standard API.

## Sample usage
 
There are 2 ways to use the cache providers we've defined: either by direct usage of <code>DistributedComputingProvider.getMap(name)</code> or with Spring <code>@Cacheable("map_name")</code>.

It's now completely transparent to the API user what cache is used and how it is implemented.

## Conclusion

In this first part, we've seen first steps of Hazelcast integration with Spring.<br>
In next parts, we'll see how to define BIG caches (here we didn't say anything about sizes, eviction policies, ...) and distributed executions (or how to move computation to data).

## References

[Hazelcast documentation](http://hazelcast.org/documentation/)<br>
[Spring cache abstraction](http://docs.spring.io/spring/docs/current/spring-framework-reference/html/cache.html)


